"""Firebase ID token doğrulaması — service account GEREKTİRMEZ.

Frontend, Firebase Auth ile giriş yapan kullanıcının ID token'ını
`Authorization: Bearer <token>` header'ında gönderir. Token, Google'ın
halka açık sertifikalarıyla doğrulanır (imza + süre + audience + issuer).

NOT: firebase-admin KULLANILMIYOR — onun verify_id_token'ı Application
Default Credentials (service account dosyası) istiyor; Render free'de
gereksiz kurulum yükü. google-auth'un JWT doğrulaması aynı işi
credential'sız yapar (Firebase'in 3. parti doğrulama dokümanındaki yöntem).

SECURITY_REQUIRE_AUTH=false iken (local dev) doğrulama atlanır.
"""
from __future__ import annotations

import threading
import time

from fastapi import Header, Request

from unisense.core.config import get_settings
from unisense.core.logging import get_logger
from unisense.domain.exceptions import AuthenticationError, AuthorizationError

logger = get_logger(__name__)

# Firebase ID token'larını imzalayan sertifikalar (halka açık endpoint)
_CERTS_URL = (
    "https://www.googleapis.com/robot/v1/metadata/x509/"
    "securetoken@system.gserviceaccount.com"
)
_CERTS_TTL_S = 3600

_certs_cache: dict | None = None
_certs_fetched_at: float = 0.0
_CERTS_LOCK = threading.Lock()


def _get_certs() -> dict:
    """Google imza sertifikalarını getir (1 saat cache'li)."""
    global _certs_cache, _certs_fetched_at
    now = time.time()
    if _certs_cache is None or now - _certs_fetched_at > _CERTS_TTL_S:
        with _CERTS_LOCK:
            now = time.time()
            if _certs_cache is None or now - _certs_fetched_at > _CERTS_TTL_S:
                import requests

                resp = requests.get(_CERTS_URL, timeout=10)
                resp.raise_for_status()
                _certs_cache = resp.json()
                _certs_fetched_at = now
                logger.info("firebase_certs_refreshed", keys=len(_certs_cache))
    return _certs_cache


def _verify_token(token: str, project_id: str) -> dict:
    """Firebase ID token'ı doğrula, claim'leri döndür. Hatalıysa raise eder."""
    from google.auth import jwt as google_jwt

    claims = google_jwt.decode(token, certs=_get_certs(), audience=project_id)
    # google_jwt.decode imza + exp + aud kontrol eder; issuer'ı biz doğrularız
    expected_iss = f"https://securetoken.google.com/{project_id}"
    if claims.get("iss") != expected_iss:
        raise ValueError(f"Beklenmeyen issuer: {claims.get('iss')}")
    if not claims.get("sub"):
        raise ValueError("Token'da kullanıcı (sub) yok")
    return claims


def _verified_claims(
    request: Request,
    authorization: str | None,
    *,
    login_message: str,
) -> dict:
    """Bearer token'ı doğrula, claim'leri döndür; request.state.uid'i yaz.

    `require_user` ve `require_recent_user` ortak kullanır. Hata mesajları ve
    log olayları `require_user`'ın eski davranışıyla birebir aynıdır.
    """
    settings = get_settings()

    if not authorization or not authorization.startswith("Bearer "):
        raise AuthenticationError(
            login_message,
            details={"header": "Authorization"},
        )
    token = authorization[len("Bearer "):].strip()

    if not settings.firebase_project_id:
        logger.error("auth_misconfigured", reason="FIREBASE_PROJECT_ID tanımsız")
        raise AuthenticationError("Sunucu yapılandırma hatası")

    try:
        claims = _verify_token(token, settings.firebase_project_id)
    except Exception as e:
        client_ip = request.client.host if request.client else "?"
        logger.warning("auth_token_invalid", ip=client_ip, error=str(e)[:120])
        raise AuthenticationError("Geçersiz veya süresi dolmuş oturum") from None

    request.state.uid = claims["sub"]
    return claims


def require_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> str | None:
    """Doğrulanmış Firebase kullanıcısının uid'ini döner.

    - SECURITY_REQUIRE_AUTH=false → None (doğrulama yok, local dev)
    - Token geçersiz/eksik → 401
    - uid ayrıca request.state.uid'e yazılır (rate limit key'i için)
    """
    if not get_settings().security_require_auth:
        return None

    claims = _verified_claims(
        request, authorization, login_message="Bu özellik için giriş yapmalısın"
    )
    uid: str = claims["sub"]
    return uid


# --- Taze giriş (hesap silme gibi kalıcı işlemler için) -----------------------

# Token'daki auth_time en fazla bu kadar önce olmalı (yeniden doğrulama penceresi)
RECENT_LOGIN_MAX_AGE_S = 300
# Saat kayması toleransı: auth_time sunucu saatinden bu kadar İLERİDE olabilir
RECENT_LOGIN_CLOCK_SKEW_S = 30


class RecentLoginRequiredError(AuthenticationError):
    """Oturum eski — istemci yeniden doğrulayıp tekrar denemeli (401)."""

    code = "yeniden_giris_gerekli"


def _now() -> float:
    return time.time()


def is_recent_login(auth_time: object, now: float | None = None) -> bool:
    """auth_time (epoch sn) taze mi? Eksik/geçersiz/gelecekteki değer → False."""
    if isinstance(auth_time, bool) or not isinstance(auth_time, (int, float)):
        return False
    age = (now if now is not None else _now()) - float(auth_time)
    return -RECENT_LOGIN_CLOCK_SKEW_S <= age <= RECENT_LOGIN_MAX_AGE_S


def require_recent_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> str:
    """Token'ı ZORUNLU doğrula ve girişin taze olduğunu garanti et; uid döndür.

    `require_user`'dan bağımsızdır (onun davranışı değişmedi):
    - SECURITY_REQUIRE_AUTH=false → 403 (doğrulamasız silme asla yapılmaz)
    - Token yok/geçersiz → 401 `auth_required`
    - auth_time eski/eksik → 401 `yeniden_giris_gerekli`
    """
    if not get_settings().security_require_auth:
        raise AuthorizationError("Bu işlem için kimlik doğrulama etkin olmalı")

    claims = _verified_claims(
        request, authorization, login_message="Bu işlem için giriş yapmalısın"
    )
    uid: str = claims["sub"]
    # Ham token yalnız bu uçta (hesap silme: iptal/devre dışı kontrolü) taşınır
    request.state.id_token = (authorization or "")[len("Bearer "):].strip()

    if not is_recent_login(claims.get("auth_time")):
        raise RecentLoginRequiredError(
            "Bu işlem için yeniden giriş yapmalısın",
            details={"max_age_seconds": RECENT_LOGIN_MAX_AGE_S},
        )
    return uid
