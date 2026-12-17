import base64
import json
import time

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jwcrypto import jwk, jws

from app.config import settings
from app.security import jwt_auth


def _b64decode(part: str) -> bytes:
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def _bearer(token: str) -> HTTPAuthorizationCredentials:
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def test_system_token_is_an_encrypted_jwe_whose_claims_cannot_be_read():
    token = jwt_auth.mint_system_token()

    parts = token.split(".")
    assert len(parts) == 5 and parts[1] == ""
    assert json.loads(_b64decode(parts[0])) == {"alg": "dir", "enc": "A256GCM"}
    for part in parts:
        assert b"system:" not in _b64decode(part)
        assert b"ADMIN" not in _b64decode(part)


def test_system_token_decrypts_to_the_system_caller():
    user = jwt_auth.require_internal_system_caller(jwt_auth.get_current_user(_bearer(jwt_auth.mint_system_token())))
    assert user.user_id == "system:ats-service" and user.role == "ADMIN"


def test_token_encrypted_with_another_secret_is_rejected(monkeypatch):
    monkeypatch.setattr(settings, "JWT_SECRET", "another-secret-0123456789abcdef0123456789abcdef")
    foreign = jwt_auth.mint_system_token()
    monkeypatch.undo()

    with pytest.raises(HTTPException) as e:
        jwt_auth.get_current_user(_bearer(foreign))
    assert e.value.status_code == 401


def test_expired_token_is_rejected():
    expired = jwt_auth.encrypt_token({"sub": "user-1", "role": "RECRUITER", "exp": int(time.time()) - 10})

    with pytest.raises(HTTPException) as e:
        jwt_auth.get_current_user(_bearer(expired))
    assert e.value.status_code == 401


def test_token_without_exp_is_rejected():
    with pytest.raises(HTTPException):
        jwt_auth.get_current_user(_bearer(jwt_auth.encrypt_token({"sub": "user-1", "role": "RECRUITER"})))


def test_signed_but_unencrypted_token_is_rejected():
    signed = jws.JWS(json.dumps({"sub": "user-1", "role": "ADMIN", "exp": int(time.time()) + 60}).encode())
    signed.add_signature(jwk.JWK(kty="oct", k=base64.urlsafe_b64encode(settings.JWT_SECRET.encode()).decode().rstrip("=")),
                         alg="HS256", protected=json.dumps({"alg": "HS256"}))

    with pytest.raises(HTTPException) as e:
        jwt_auth.get_current_user(_bearer(signed.serialize(compact=True)))
    assert e.value.status_code == 401


def test_altered_token_is_rejected():
    parts = jwt_auth.mint_system_token().split(".")
    parts[3] = ("B" if parts[3][0] == "A" else "A") + parts[3][1:]

    with pytest.raises(HTTPException):
        jwt_auth.get_current_user(_bearer(".".join(parts)))
