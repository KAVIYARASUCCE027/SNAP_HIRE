"""
Token handling for ats-service — both directions:

1. Checking INCOMING tokens on recruiter/admin-facing endpoints (e.g. GET /ats/results/{id}).

2. Minting a short-lived INTERNAL system token for OUTBOUND calls this service makes to
   resume-service/job-service/application-service when there is no end-user request to forward a
   token from (this consumer runs off a RabbitMQ event, not an HTTP request). `sub` identifies the
   caller as a system principal; `role: ADMIN` is what every downstream authorization check in
   this codebase already treats as "trusted internal caller" — confirmed against every endpoint
   this service calls.

Every SnapHire token is an encrypted JWT: a compact JWE with "alg":"dir" and "enc":"A256GCM".
AES-256-GCM hides the claims and, being authenticated encryption, also makes a token impossible to
forge or alter without the key. The key is the SHA-256 of the shared JWT_SECRET, derived exactly
like the Java services' JweKeys and the Node services' config/jwt.ts.
"""
import hashlib
import json
import time
from functools import lru_cache
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwcrypto import jwe, jwk
from jwcrypto.common import base64url_encode

from app.config import settings

_bearer_scheme = HTTPBearer(auto_error=False)

_MIN_SECRET_BYTES = 32
_JWE_HEADER = {"alg": "dir", "enc": "A256GCM"}


@lru_cache(maxsize=4)
def _key_for(secret: str) -> jwk.JWK:
    secret_bytes = secret.encode("utf-8")
    if len(secret_bytes) < _MIN_SECRET_BYTES:
        raise RuntimeError(f"JWT_SECRET must be at least {_MIN_SECRET_BYTES} bytes long")
    return jwk.JWK(kty="oct", k=base64url_encode(hashlib.sha256(secret_bytes).digest()))


def encrypt_token(claims: dict) -> str:
    token = jwe.JWE(json.dumps(claims, separators=(",", ":")).encode("utf-8"), protected=json.dumps(_JWE_HEADER))
    token.add_recipient(_key_for(settings.JWT_SECRET))
    return token.serialize(compact=True)


def decrypt_token(token: str) -> dict:
    """The token's claims; raises ValueError if it can't be decrypted, isn't a JSON object, or has expired."""
    try:
        parsed = jwe.JWE(algs=list(_JWE_HEADER.values()))
        parsed.deserialize(token, key=_key_for(settings.JWT_SECRET))
        claims = json.loads(parsed.payload)
    except Exception as e:  # malformed, wrong key, altered, signed-only: all simply invalid
        raise ValueError("token could not be decrypted") from e
    if not isinstance(claims, dict):
        raise ValueError("token payload is not a JSON object")
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool) or exp <= time.time():
        raise ValueError("token is expired or has no exp claim")
    return claims


class AuthenticatedUser:
    def __init__(self, user_id: str, role: str):
        self.user_id = user_id
        self.role = role


def mint_system_token() -> str:
    now = int(time.time())
    return encrypt_token({
        "sub": f"system:{settings.SERVICE_NAME}",
        "role": "ADMIN",
        "iat": now,
        "exp": now + settings.SYSTEM_TOKEN_TTL_SECONDS,
    })


def _decode(token: str) -> dict:
    try:
        return decrypt_token(token)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> AuthenticatedUser:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    claims = _decode(credentials.credentials)
    user_id = claims.get("sub")
    role = claims.get("role")
    if not user_id or not role:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing sub/role claim")
    return AuthenticatedUser(user_id=user_id, role=role)


def require_recruiter_or_admin(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    if user.role not in ("RECRUITER", "ADMIN"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Recruiter or admin role required")
    return user


def require_candidate_or_admin(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    if user.role not in ("CANDIDATE", "ADMIN"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Candidate or admin role required")
    return user


def extract_bearer_token(request: Request) -> str:
    """The raw token string, for endpoints that need to forward the caller's own credentials to
    another service (rather than mint a system token) — e.g. so resume-service's/job-service's
    own authorization checks run as the real caller, not as this service."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    return header.removeprefix("Bearer ").strip()


def require_internal_system_caller(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    """Gates endpoints meant only for other services' system tokens (see mint_system_token) —
    no human user role should ever call these directly."""
    if user.role != "ADMIN" or not user.user_id.startswith("system:"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Internal endpoint")
    return user
