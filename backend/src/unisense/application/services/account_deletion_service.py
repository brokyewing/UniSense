"""Hesap silme (ADR-8) — kullanıcı verisi + Firebase Auth kullanıcısı.

Sıra (değişmez):
  1. `users/{uid}` ve ALTINDAKİ HER ŞEY (Admin SDK `recursive_delete`; iç içe
     `sessions/*/messages` dahil — alt koleksiyon listesi tutulmaz, bu yüzden
     yeni alt koleksiyon eklense de kapsanır). SERİ BulkWriter kullanılır:
     varsayılan paralel mod toplu RPC hatasını yutuyordu (kısmi silme "başarılı"
     görünüyordu). Silmeden sonra DOĞRULANIR: belge yok + alt koleksiyon yok;
     veri kaldıysa 502 ve Auth silinmez;
  2. `siralama/{uid}`;
  3. Firebase Auth kullanıcısı;
  4. PostHog kişi kaydı (en iyi çaba — yapılandırılmışsa; hata olsa da silme başarılı).

NOT: Firebase Storage `avatars/{uid}/` bugün kullanılmıyor; açılırsa silme
akışına eklenmeli.

Tekrarlanabilir: belge/kullanıcı zaten yoksa başarıdır; kısmi hatadan sonraki
çağrı kalanı tamamlar. Firestore adımı başarısız olursa Auth kullanıcısı
SİLİNMEZ (kullanıcı tekrar deneyebilsin).

GİZLİLİK: log ve hata mesajlarında ham uid YOK. Google istisna metinleri belge
yolu (=uid) içerebildiği için yalnız istisna SINIF adı loglanır.
"""
from __future__ import annotations

from unisense.core.config import get_settings
from unisense.core.logging import get_logger
from unisense.domain.exceptions import (
    AuthenticationError,
    ServiceNotReadyError,
    UpstreamError,
)
from unisense.infrastructure.firebase_admin_app import get_firebase_app
from unisense.security.audit_log import uid_hash as _audit_uid_hash

logger = get_logger(__name__)

# `firestore.rules`'taki üst düzey `match /<koleksiyon>/{uid}` koleksiyonları.
# Sapma testi (tests/test_hesap_sil.py) kurallarla bu listeyi karşılaştırır.
# `users` özyinelemeli silindiği için alt koleksiyonları burada TUTULMAZ.
UID_KOLEKSIYONLARI: tuple[str, ...] = ("users", "siralama")


class SessionInvalidError(AuthenticationError):
    """Token iptal edilmiş ya da kullanıcı devre dışı (401)."""

    code = "oturum_gecersiz"


class PartialDeletionError(UpstreamError):
    """Silme sessizce yarım kaldı — veri duruyor, Auth silinmedi (502)."""

    audit_sonuc = "kismi"  # denetim kaydı etiketi; API kodu upstream_error kalır


def uid_hash(uid: str) -> str:
    """Denetim kaydı için uid'in anahtarlı kısa özeti (tek kaynak: audit_log)."""
    return _audit_uid_hash(uid)


def _firestore_client(app):
    from firebase_admin import firestore

    return firestore.client(app)


# SDK'nın varsayılan yeniden deneme sınırı (BulkWriter._default_on_error: 15 deneme)
_MAX_WRITE_ATTEMPTS = 15


def _serial_bulk_writer(db, failures: list):
    """SERİ BulkWriter; kalıcı olarak düşen yazmaları `failures` listesine toplar.

    Yeniden deneme sınırı SDK varsayılanıyla aynıdır; fark: sınır aşılınca hata
    sessizce yutulmaz, listeye eklenir (çağıran 502 `kismi` verir).
    """
    from google.cloud.firestore_v1.bulk_writer import BulkWriterOptions, SendMode

    writer = db.bulk_writer(BulkWriterOptions(mode=SendMode.serial))

    def on_error(failure, _writer) -> bool:
        if failure.attempts < _MAX_WRITE_ATTEMPTS:
            return True  # yeniden dene
        failures.append(failure)
        return False

    writer.on_write_error(on_error)
    return writer


def _verify_session(token: str, app) -> dict | None:
    """İptal edilmiş token / devre dışı kullanıcıyı reddet (Admin: check_revoked).

    Dönüş: doğrulanan claim'ler; ya da `None` = Auth kullanıcısı ZATEN YOK
    (önceki bir çağrı silmiş → tekrarlanabilirlik, çağıran 200 ile bitirir).
    Hata eşlemesi:
      - `UserNotFoundError` → None
      - `InvalidIdTokenError` (iptal ve süre dolumu dahil), `UserDisabledError`
        → 401 `oturum_gecersiz`
      - diğerleri (ağ, sertifika, ...) → 502 `upstream_error`, silme YOK
    """
    from firebase_admin import auth

    try:
        return auth.verify_id_token(token, app=app, check_revoked=True)
    except auth.UserNotFoundError:
        return None
    except (auth.InvalidIdTokenError, auth.UserDisabledError):
        raise SessionInvalidError("Oturum geçersiz, yeniden giriş yap") from None
    except Exception as e:
        logger.error("hesap_sil_oturum_dogrulanamadi", error_type=type(e).__name__)
        raise UpstreamError("Oturum doğrulanamadı, tekrar dene") from None


def _delete_auth_user(uid: str, app) -> bool:
    """Auth kullanıcısını sil; zaten yoksa False (hata değil)."""
    from firebase_admin import auth

    try:
        auth.delete_user(uid, app=app)
        return True
    except auth.UserNotFoundError:
        return False


def ensure_ready():
    """Admin yapılandırılmış ve doğru projede mi? Değilse 503 — silme çağrısı YOK.

    Admin projesi `FIREBASE_PROJECT_ID`'den farklıysa, token'ı doğrulayan proje ile
    silinen proje ayrışır (yanlış projede `UserNotFound` "başarı" sayılırdı).
    """
    app = get_firebase_app()
    if app is None:
        logger.error("hesap_sil_admin_yok")
        raise ServiceNotReadyError("Hesap silme şu an kullanılamıyor")
    beklenen = get_settings().firebase_project_id
    if not beklenen or getattr(app, "project_id", None) != beklenen:
        logger.error("hesap_sil_proje_uyusmuyor")
        raise ServiceNotReadyError("Hesap silme şu an kullanılamıyor")
    return app


def _kalinti_var_mi(user_ref) -> bool:
    """`users/{uid}` belgesi ya da altında herhangi bir alt koleksiyon kaldı mı?"""
    if user_ref.get().exists:
        return True
    return any(True for _ in user_ref.collections())


def _delete_posthog_person(uid: str) -> str:
    """PostHog kişi kaydını sil (en iyi çaba). Dönüş: atlandi | silindi | hata.

    Yalnız `posthog_project_id` ve `posthog_personal_api_key` birlikte doluysa
    çağrılır. Hata silmeyi bozmaz (çağıran 200 döner; tekrar çağrı yeniden dener).
    Loglarda ham uid ve yanıt gövdesi YOK.
    """
    import httpx

    settings = get_settings()
    project_id = settings.posthog_project_id
    api_key = settings.posthog_personal_api_key
    if not project_id and not api_key:
        return "atlandi"
    if not project_id or not api_key:
        logger.error("hesap_sil_posthog_yapilandirma_eksik")
        return "atlandi"
    url = f"{settings.posthog_api_host.rstrip('/')}/api/projects/{project_id}/persons/bulk_delete/"
    try:
        yanit = httpx.post(
            url,
            headers={"Authorization": f"Bearer {api_key}"},
            json={"distinct_ids": [uid], "delete_events": True, "delete_recordings": True},
            timeout=10,
        )
        yanit.raise_for_status()
        return "silindi"
    except httpx.HTTPStatusError as e:
        logger.error("hesap_sil_posthog_hata", status=e.response.status_code)
        return "hata"
    except Exception as e:
        logger.error("hesap_sil_posthog_hata", error_type=type(e).__name__)
        return "hata"


def delete_account(uid: str, id_token: str) -> str:
    """Kullanıcının tüm verisini ve Auth kaydını sırayla sil (hata → DomainError).

    Dönüş: PostHog adımının sonucu — "atlandi" | "silindi" | "hata".
    """
    app = ensure_ready()
    claims = _verify_session(id_token, app)
    kullanici_yok = claims is None  # Auth kaydı zaten silinmiş → yalnız veri temizliği
    if claims is not None and claims.get("uid", claims.get("sub")) != uid:
        raise SessionInvalidError("Oturum geçersiz, yeniden giriş yap")

    try:
        db = _firestore_client(app)
        user_ref = db.collection("users").document(uid)
        yazma_hatalari: list = []
        db.recursive_delete(user_ref, bulk_writer=_serial_bulk_writer(db, yazma_hatalari))
    except Exception as e:
        logger.error("hesap_sil_firestore_hata", error_type=type(e).__name__)
        raise UpstreamError("Hesap verileri silinemedi, tekrar dene") from None

    if yazma_hatalari:
        logger.error("hesap_sil_yazma_dustu", adet=len(yazma_hatalari))
        raise PartialDeletionError("Hesap verileri silinemedi, tekrar dene")

    # BulkWriter hatayı yutmuş olabilir → sessiz kısmi silmeyi yakala
    try:
        kalinti = _kalinti_var_mi(user_ref)
    except Exception as e:
        logger.error("hesap_sil_dogrulama_hata", error_type=type(e).__name__)
        raise UpstreamError("Hesap verileri silinemedi, tekrar dene") from None
    if kalinti:
        logger.error("hesap_sil_kismi_silme")
        raise PartialDeletionError("Hesap verileri silinemedi, tekrar dene")

    try:
        db.collection("siralama").document(uid).delete()
    except Exception as e:
        logger.error("hesap_sil_siralama_hata", error_type=type(e).__name__)
        raise UpstreamError("Hesap verileri silinemedi, tekrar dene") from None

    if not kullanici_yok:
        try:
            _delete_auth_user(uid, app)
        except Exception as e:
            logger.error("hesap_sil_auth_hata", error_type=type(e).__name__)
            raise UpstreamError("Hesap silinemedi, tekrar dene") from None

    # Auth kullanıcısı zaten yokken de PostHog kişi kaydı silinir (tekrarlanabilirlik)
    return _delete_posthog_person(uid)
