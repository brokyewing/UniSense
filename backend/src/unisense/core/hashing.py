"""Anahtarlı HMAC özetleri — denetim kaydı ve cevap önbelleğinin ortak anahtarı.

Denetim kaydı (`audit_log`) ve cevap önbelleği anahtarı (`ask_service`) AYNI
HMAC anahtarını (`audit_hash_secret`; boşsa süreç başına rastgele 32 bayt)
paylaşır. Böylece önbellek anahtarı da denetimdeki `query_hash` ile aynı
sınıftadır: ham sorgu ya da tuzsuz sha256 hiçbir yere yazılmaz.

Bu modül yalnız `core.config` + `core.logging`'e bağlıdır — FastAPI yok.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
import threading

from unisense.core.config import get_settings
from unisense.core.logging import get_logger

logger = get_logger(__name__)

_FALLBACK_KEY: bytes | None = None
_KEY_LOCK = threading.Lock()


def _key() -> bytes:
    """HMAC anahtarı: `audit_hash_secret` doluysa o; boşsa süreç başına rastgele 32 bayt.

    Rastgele anahtar bir kez üretilir ve eksikliği bir kez loglanır (anahtarın
    kendisi asla loglanmaz). Böylece ayar unutulsa bile denetim kaydına ham uid
    ya da tuzsuz sha256 yazılmaz.
    """
    global _FALLBACK_KEY
    secret = get_settings().audit_hash_secret
    if secret:
        return secret.encode("utf-8")
    with _KEY_LOCK:
        if _FALLBACK_KEY is None:
            _FALLBACK_KEY = secrets.token_bytes(32)
            logger.warning("audit_hash_secret_missing")
        return _FALLBACK_KEY


def hmac_hex(value: str, length: int = 16) -> str:
    """Anahtarlı HMAC-SHA256 hex özet (`length` hane; ham değer saklanmaz)."""
    digest = hmac.new(_key(), value.encode("utf-8"), hashlib.sha256).hexdigest()
    return digest[:length]


def uid_hash(uid: str) -> str:
    """Denetim kaydı için uid'in anahtarlı kısa özeti (ham uid asla yazılmaz)."""
    return hmac_hex(uid)
