"""Firebase Admin SDK başlatması — tek yerde (push servisi + hesap silme).

Önce `FIREBASE_SERVICE_ACCOUNT_JSON`, yoksa `FIREBASE_SERVICE_ACCOUNT_PATH`
dosyası kullanılır. Yapılandırma yoksa ya da başlatma başarısızsa `None`
döner (çağıran karar verir: push atlanır, hesap silme 503 verir).
"""
from __future__ import annotations

import json
import os
import threading

from unisense.core.logging import get_logger

logger = get_logger(__name__)

# Firebase Admin SDK — opsiyonel bağımlılık
try:
    import firebase_admin
    from firebase_admin import credentials

    FIREBASE_ADMIN_AVAILABLE = True
except ImportError:
    FIREBASE_ADMIN_AVAILABLE = False
    logger.warning("firebase_admin not installed — push notifications disabled")

_DEFAULT_SERVICE_ACCOUNT_PATH = "firebase-service-account.json"

_firebase_app = None
_INIT_LOCK = threading.Lock()


def get_firebase_app():
    """Başlatılmış Firebase Admin app'ini döndür; yapılandırılamazsa None."""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app
    if not FIREBASE_ADMIN_AVAILABLE:
        return None

    with _INIT_LOCK:
        if _firebase_app is not None:
            return _firebase_app

        sa_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
        sa_path = os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH", _DEFAULT_SERVICE_ACCOUNT_PATH)

        cred = None
        if sa_json:
            try:
                cred = credentials.Certificate(json.loads(sa_json))
            except Exception as e:
                logger.error("firebase_admin json parse error", error=str(e)[:200])
                return None
        elif os.path.exists(sa_path):
            try:
                cred = credentials.Certificate(sa_path)
            except Exception as e:
                logger.error("firebase_admin cert error", error=str(e)[:200])
                return None
        else:
            logger.warning("firebase_admin service account not found", path=sa_path)
            return None

        try:
            _firebase_app = firebase_admin.initialize_app(cred)
            logger.info("firebase_admin initialized")
            return _firebase_app
        except Exception as e:
            logger.error("firebase_admin init error", error=str(e)[:200])
            return None
