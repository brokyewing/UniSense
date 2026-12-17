from unisense.core.logging import get_logger
from unisense.infrastructure.firebase_admin_app import (
    FIREBASE_ADMIN_AVAILABLE as _FIREBASE_ADMIN_AVAILABLE,
)
from unisense.infrastructure.firebase_admin_app import get_firebase_app

logger = get_logger(__name__)

if _FIREBASE_ADMIN_AVAILABLE:
    from firebase_admin import messaging


def _init_firebase():
    """Ortak Admin başlatması (infrastructure/firebase_admin_app.py)."""
    return get_firebase_app()


def _get_user_tokens(uid: str) -> list[str]:
    """Kullanıcının FCM token'larını Firestore'dan oku.

    `users/{uid}/pushTokens` alt koleksiyonundaki doküman ID'leri token'dır.
    Firebase yoksa veya okuma başarısız olursa boş liste döner (bildirim atlanır).
    """
    app = _init_firebase()
    if app is None:
        return []
    try:
        from firebase_admin import firestore

        db = firestore.client()
        docs = db.collection("users").document(uid).collection("pushTokens").stream()
        return [doc.id for doc in docs]
    except Exception as e:
        logger.error("get_user_tokens_error", error=str(e)[:200])
        return []


def send_push_notification(tokens: list[str], title: str, body: str, data: dict | None = None) -> dict:
    """FCM push bildirim gönder."""
    app = _init_firebase()
    if app is None:
        return {"status": "disabled", "message": "Firebase Admin SDK not available"}

    if not tokens:
        return {"status": "skipped", "message": "No tokens provided"}

    try:
        message = messaging.MulticastMessage(
            notification=messaging.Notification(title=title, body=body),
            data=data or {},
            tokens=tokens,
        )
        response = messaging.send_each_for_multicast(message)
        logger.info("push_sent", success=response.success_count, failure=response.failure_count)
        return {
            "status": "ok",
            "success": response.success_count,
            "failure": response.failure_count,
        }
    except Exception as e:
        logger.error("push_send_error", error=str(e)[:200])
        return {"status": "error", "message": "Bildirim gönderilemedi"}


def send_exam_reminder(uid: str, exam_type: str = "YKS", days_left: int = 30) -> dict:
    """Sınav hatırlatma bildirimi gönder."""
    return send_push_notification(
        tokens=_get_user_tokens(uid),
        title=f"{exam_type} Sınavı Hatırlatması",
        body=f"{exam_type} sınavına {days_left} gün kaldı. Çalışmaya devam et!",
        data={"type": "exam_reminder", "exam_type": exam_type, "days_left": str(days_left)},
    )


def send_streak_reminder(uid: str, streak: int = 0) -> dict:
    """Seri hatırlatma bildirimi gönder."""
    return send_push_notification(
        tokens=_get_user_tokens(uid),
        title="Çalışma Serin 🔥",
        body=f"{streak} günlük serin var. Bugün de çalışarak serini koru!",
        data={"type": "streak_reminder", "streak": str(streak)},
    )