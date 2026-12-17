"""
Only assessment-service may call the analysis endpoints. Candidates never talk to this service
directly: their frames go to assessment-service, which checks that the attempt is theirs and still
active before forwarding the image here with its own minted system token (`role: ADMIN`,
`sub: system:<service>`, the same convention as ats-service's jwt_auth.py).

Every SnapHire token is an encrypted JWT: a compact JWE with "alg":"dir" and "enc":"A256GCM",
keyed with the SHA-256 of the shared JWT_SECRET (the same derivation every service uses).
AES-256-GCM is authenticated encryption, so an altered, foreign or merely signed token fails to
decrypt and is rejected.
"""
import hashlib
import json
import time
from functools import lru_cache
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwcrypto import jwe, jwk
from jwcrypto.common import base64url_encode

from app.config import settings

_bearer_scheme = HTTPBearer(auto_error=False)

_MIN_SECRET_BYTES = 32
_ALLOWED_ALGS = ["dir", "A256GCM"]


@lru_cache(maxsize=4)
def key_for(secret: str) -> jwk.JWK:
    secret_bytes = secret.encode("utf-8")
    if len(secret_bytes) < _MIN_SECRET_BYTES:
        raise RuntimeError(f"JWT_SECRET must be at least {_MIN_SECRET_BYTES} bytes long")
    return jwk.JWK(kty="oct", k=base64url_encode(hashlib.sha256(secret_bytes).digest()))


def _decrypt(token: str) -> dict:
    parsed = jwe.JWE(algs=_ALLOWED_ALGS)
    parsed.deserialize(token, key=key_for(settings.JWT_SECRET))
    claims = json.loads(parsed.payload)
    if not isinstance(claims, dict):
        raise ValueError("token payload is not a JSON object")
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool) or exp <= time.time():
        raise ValueError("token is expired or has no exp claim")
    return claims


def require_internal_system_caller(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> str:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    try:
        claims = _decrypt(credentials.credentials)
    except Exception:  # malformed, wrong key, altered, signed-only or expired: all simply invalid
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    subject = claims.get("sub") or ""
    if claims.get("role") != "ADMIN" or not isinstance(subject, str) or not subject.startswith("system:"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Internal system caller required")
    return subject
