"""POST /api/v1/hesap/sil — ağsız testler (sahte Firestore + sahte Auth).

Gerçek Firebase'e istek YOK: `get_firebase_app`, `_firestore_client` ve
`_delete_auth_user` sahtelerle değiştirilir; token doğrulaması `_verify_token`
sahtesiyle yapılır.
"""
import json
import logging
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from firebase_admin import _auth_client, auth
from firebase_admin import exceptions as fb_exc

from unisense.api.middleware import error_handler, rate_limit
from unisense.api.v1 import routes
from unisense.application.services import account_deletion_service as svc
from unisense.core.config import get_settings
from unisense.security import audit_log, firebase_auth

_ORIJINAL_VERIFY_SESSION = svc._verify_session  # fixture sahtesinden ÖNCE yakala

UID = "uid_gizli_ABC123xyz"
EMAIL = "aday@example.com"
NOW = 1_800_000_000.0
# google-auth/grpc kurulum uyarısı (üçüncü taraf): firestore içe aktarımı tetikler
pytestmark = pytest.mark.filterwarnings("ignore:grpcio:FutureWarning")

RULES_PATH = Path(__file__).resolve().parents[2] / "firestore.rules"


# --- Sahteler -----------------------------------------------------------------


class FakeRef:
    def __init__(self, db, path):
        self.db, self.path = db, path

    def delete(self):
        if self.db.fail_on == "siralama" and self.path.startswith("siralama/"):
            raise RuntimeError(f"siralama patladi: {self.path}")
        self.db.calls.append(("delete", self.path))

    def document(self, doc_id):
        return FakeRef(self.db, f"{self.path}/{doc_id}")

    def get(self):
        return SimpleNamespace(exists=self.db.leftover == "doc")

    def collections(self):
        return iter(["sessions"] if self.db.leftover == "subcollection" else [])


class FakeDB:
    def __init__(self, calls, fail_on=None, leftover=None, dropped=False):
        self.calls, self.fail_on, self.leftover = calls, fail_on, leftover
        self.dropped = dropped
        self.writer_options = None
        self.writer = None

    def collection(self, name):
        return FakeRef(self, name)

    def bulk_writer(self, options=None):
        self.writer_options = options
        self.writer = SimpleNamespace(options=options, on_error=None)
        self.writer.on_write_error = lambda cb: setattr(self.writer, "on_error", cb)
        return self.writer

    def recursive_delete(self, ref, *, bulk_writer=None):
        if self.fail_on == "recursive_delete":
            raise RuntimeError(f"firestore patladi: {ref.path}")  # yol uid içerir
        from google.cloud.firestore_v1.bulk_writer import SendMode

        assert bulk_writer is not None, "varsayılan (paralel) BulkWriter kullanıldı"
        assert bulk_writer.options.mode == SendMode.serial
        self.calls.append(("recursive_delete", ref.path))
        if self.dropped:  # yazma 15 denemeden sonra DÜŞTÜ, istisna yok
            self.writer.on_error(SimpleNamespace(attempts=15), self.writer)
        # leftover: SDK hatayı YUTTU, istisna yok ama veri kaldı (paralel modun hatası)


class Env:
    """Test ortamı: silme çağrıları `calls` listesinde sırayla toplanır."""

    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.fail_on: str | None = None
        self.leftover: str | None = None  # "doc" | "subcollection"
        self.admin_ready = True
        self.admin_project = "unisense-test"
        self.auth_missing = False  # Auth kullanıcısı zaten yok
        self.revoked = False
        self.dropped = False
        self.real_session = False  # True: GERÇEK _verify_session + verify_id_token zinciri
        self.user_state = "ok"  # ok|yok|iptal|devre_disi|ag|sertifika|gecersiz|suresi_dolmus
        self.claims_extra: dict = {}
        self.db: FakeDB | None = None


@pytest.fixture
def env(monkeypatch):
    e = Env()
    get_settings.cache_clear()
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    monkeypatch.setenv("SECURITY_REQUIRE_API_KEY", "false")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "unisense-test")

    monkeypatch.setattr(firebase_auth, "_now", lambda: NOW)

    def fake_verify(token, project_id):
        if token == "gecersiz":
            raise ValueError("imza hatali")
        return {"sub": token, "email": EMAIL, "auth_time": NOW - 60, **e.claims_extra}

    monkeypatch.setattr(firebase_auth, "_verify_token", fake_verify)

    monkeypatch.setattr(
        svc,
        "get_firebase_app",
        lambda: SimpleNamespace(project_id=e.admin_project) if e.admin_ready else None,
    )

    def fake_client(app):
        e.db = FakeDB(e.calls, e.fail_on, e.leftover, e.dropped)
        return e.db

    monkeypatch.setattr(svc, "_firestore_client", fake_client)

    class FakeAuthClient(_auth_client.Client):
        """Gerçek Client.verify_id_token / _check_jwt_revoked_or_disabled çalışır;
        yalnız HTTP katmanı (token doğrulayıcı ve get_user) sahte."""

        def __init__(self):
            self._tenant_id = None
            self._token_verifier = SimpleNamespace(verify_id_token=self._tv)

        def _tv(self, token, clock_skew_seconds=0):
            hata = {
                "gecersiz": auth.InvalidIdTokenError("bozuk"),
                "suresi_dolmus": auth.ExpiredIdTokenError("doldu", None),
                "sertifika": auth.CertificateFetchError("sertifika alinamadi", None),
            }.get(e.user_state)
            if hata:
                raise hata
            return {"uid": token, "sub": token, "iat": int(NOW) - 60}

        def get_user(self, uid):
            if e.user_state == "yok":
                raise auth.UserNotFoundError("yok")
            if e.user_state == "ag":
                raise fb_exc.UnavailableError("ag hatasi")
            return SimpleNamespace(
                disabled=e.user_state == "devre_disi",
                tokens_valid_after_timestamp=(
                    (int(NOW) + 600) * 1000 if e.user_state == "iptal" else 0
                ),
            )

    monkeypatch.setattr(auth, "_get_client", lambda app: FakeAuthClient())

    def fake_session(token, app):
        if e.real_session:
            return _ORIJINAL_VERIFY_SESSION(token, app)
        if e.revoked:
            raise svc.SessionInvalidError("iptal")
        return {"sub": token, "uid": token}

    monkeypatch.setattr(svc, "_verify_session", fake_session)

    def fake_delete_auth(uid, app):
        if e.fail_on == "auth":
            raise RuntimeError(f"auth patladi: {uid}")
        if e.auth_missing:
            return False
        e.calls.append(("auth", uid))
        return True

    monkeypatch.setattr(svc, "_delete_auth_user", fake_delete_auth)
    rate_limit.limiter.reset()
    yield e
    rate_limit.limiter.reset()
    get_settings.cache_clear()


@pytest.fixture
def audit_lines(monkeypatch):
    """Gerçek `audit()` çalışır ama dosya yerine bellekteki işleyiciye yazar."""
    lines: list[str] = []

    class ListHandler(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())

    monkeypatch.setattr(audit_log, "_get_audit_handler", lambda path: ListHandler())
    return lines


@pytest.fixture
def client(env, audit_lines):
    app = FastAPI()
    rate_limit.install(app)
    error_handler.install(app)
    app.include_router(routes.router)
    return TestClient(app, raise_server_exceptions=False)


def _post(client, token=UID, extra_headers=None, **kw):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    headers.update(extra_headers or {})
    return client.post("/api/v1/hesap/sil", headers=headers, **kw)


# --- Kimlik -------------------------------------------------------------------


def test_token_yok_401_ve_silme_yok(client, env):
    r = _post(client, token=None)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "auth_required"
    assert env.calls == []


def test_gecersiz_token_401_ve_silme_yok(client, env):
    r = _post(client, token="gecersiz")
    assert r.status_code == 401
    assert env.calls == []


def test_auth_kapaliyken_silme_yapilmaz(client, env, monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "false")
    get_settings.cache_clear()
    r = _post(client)  # geçerli görünen token olsa bile
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "forbidden"
    assert env.calls == []


def test_eski_auth_time_yeniden_giris_gerekli(client, env):
    env.claims_extra = {"auth_time": NOW - 301}
    r = _post(client)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "yeniden_giris_gerekli"
    assert env.calls == []


def test_auth_time_eksikse_yeniden_giris_gerekli(client, env, monkeypatch):
    monkeypatch.setattr(
        firebase_auth, "_verify_token", lambda t, p: {"sub": t, "email": EMAIL}
    )
    r = _post(client)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "yeniden_giris_gerekli"
    assert env.calls == []


@pytest.mark.parametrize(
    ("yas_sn", "taze"),
    [
        (0, True),
        (299, True),
        (300, True),  # sınır dahil
        (301, False),
        (-30, True),  # saat kayması toleransı: 30 sn ileri
        (-31, False),
    ],
)
def test_taze_giris_siniri(yas_sn, taze):
    assert firebase_auth.is_recent_login(NOW - yas_sn, now=NOW) is taze


@pytest.mark.parametrize("deger", [None, "123", True, [], {}])
def test_gecersiz_auth_time_tipi_taze_sayilmaz(deger):
    assert firebase_auth.is_recent_login(deger, now=NOW) is False


# --- Silme akışı --------------------------------------------------------------


def test_basarili_akis_sirasi_users_siralama_auth(client, env):
    r = _post(client)
    assert r.status_code == 200
    assert r.json() == {"silindi": True}
    assert env.calls == [
        ("recursive_delete", f"users/{UID}"),
        ("delete", f"siralama/{UID}"),
        ("auth", UID),
    ]


def test_bos_json_govdesi_kabul_edilir(client, env):
    assert _post(client, json={}).status_code == 200


def test_ikinci_cagri_da_200_tekrarlanabilir(client, env):
    assert _post(client).status_code == 200
    env.calls.clear()
    env.auth_missing = True  # kullanıcı zaten silinmiş
    r = _post(client)
    assert r.status_code == 200
    assert r.json() == {"silindi": True}
    assert env.calls == [
        ("recursive_delete", f"users/{UID}"),
        ("delete", f"siralama/{UID}"),
    ]


def test_auth_kullanicisi_yoksa_gercek_yardimci_basari_sayar(monkeypatch):
    from firebase_admin import auth

    def raise_not_found(uid, app=None):
        raise auth.UserNotFoundError("yok")

    monkeypatch.setattr(auth, "delete_user", raise_not_found)
    assert svc._delete_auth_user(UID, object()) is False


def test_admin_yoksa_503_ve_hicbir_silme_cagrisi_yok(client, env, monkeypatch):
    env.admin_ready = False
    firestore_cagrildi = []
    monkeypatch.setattr(svc, "_firestore_client", lambda app: firestore_cagrildi.append(1))
    r = _post(client)
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "hizmet_hazir_degil"
    assert env.calls == []
    assert firestore_cagrildi == []


def test_firestore_hatasinda_auth_kullanicisi_silinmez(client, env):
    env.fail_on = "recursive_delete"
    r = _post(client)
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "upstream_error"
    assert UID not in r.text
    assert all(c[0] != "auth" for c in env.calls)
    assert ("delete", f"siralama/{UID}") not in env.calls

    # Kullanıcı tekrar deneyebilir
    env.fail_on = None
    assert _post(client).status_code == 200
    assert env.calls[-1] == ("auth", UID)


def test_auth_adimi_hatasi_502_ve_tekrar_denenebilir(client, env):
    env.fail_on = "auth"
    assert _post(client).status_code == 502
    env.fail_on = None
    assert _post(client).status_code == 200


def test_siralama_hatasinda_502_ve_auth_silinmez(client, env):
    env.fail_on = "siralama"
    r = _post(client)
    assert r.status_code == 502
    assert UID not in r.text
    assert ("recursive_delete", f"users/{UID}") in env.calls
    assert all(c[0] != "auth" for c in env.calls)
    env.fail_on = None
    assert _post(client).status_code == 200  # tekrar denenebilir


@pytest.mark.parametrize("kalinti", ["doc", "subcollection"])
def test_sessiz_kismi_silme_502_auth_ve_siralama_silinmez(client, env, audit_lines, kalinti):
    """SDK istisna FIRLATMADAN döner ama veri kalır → 'başarılı' sayılmamalı."""
    env.leftover = kalinti
    r = _post(client)
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "upstream_error"
    assert env.calls == [("recursive_delete", f"users/{UID}")]
    assert json.loads(audit_lines[0])["sonuc"] == "kismi"


def test_seri_bulk_writer_kullanilir(client, env):
    assert _post(client).status_code == 200
    from google.cloud.firestore_v1.bulk_writer import SendMode

    assert env.db.writer_options.mode == SendMode.serial


def test_admin_projesi_uyusmuyorsa_503_ve_silme_yok(client, env):
    env.admin_project = "baska-proje"
    r = _post(client)
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "hizmet_hazir_degil"
    assert env.calls == []


def test_iptal_edilmis_token_veya_devre_disi_kullanici_reddedilir(client, env):
    env.revoked = True
    r = _post(client)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "oturum_gecersiz"
    assert env.calls == []


def test_gercek_oturum_dogrulama_check_revoked_ile_cagrilir(monkeypatch):
    from firebase_admin import auth

    gelen = {}

    def fake_verify(token, app=None, check_revoked=False, **kw):
        gelen["check_revoked"] = check_revoked
        return {"sub": "u"}

    monkeypatch.setattr(auth, "verify_id_token", fake_verify)
    svc._verify_session("tok", object())
    assert gelen["check_revoked"] is True

    for hata in (auth.RevokedIdTokenError("x"), auth.UserDisabledError("x")):
        def raiser(token, app=None, check_revoked=False, hata=hata, **kw):
            raise hata

        monkeypatch.setattr(auth, "verify_id_token", raiser)
        with pytest.raises(svc.SessionInvalidError):
            svc._verify_session("tok", object())


def test_idor_govde_sorgu_baslikta_uid_yok_sayilir(client, env):
    r = _post(
        client,
        params={"uid": "kurban"},
        extra_headers={"X-Uid": "kurban", "X-User-Id": "kurban"},
        json={"uid": "kurban"},
    )
    assert r.status_code == 200
    assert env.calls == [
        ("recursive_delete", f"users/{UID}"),
        ("delete", f"siralama/{UID}"),
        ("auth", UID),
    ]
    assert all("kurban" not in c[1] for c in env.calls)


def test_oturum_uid_ile_token_uid_ayrisirsa_reddedilir(client, env, monkeypatch):
    monkeypatch.setattr(svc, "_verify_session", lambda t, a: {"sub": "baskasi", "uid": "baskasi"})
    assert _post(client).status_code == 401
    assert env.calls == []


# --- GERÇEK oturum doğrulama zinciri (yalnız HTTP katmanı sahte) --------------


def test_gercek_zincir_kullanici_yok_200_veri_temizlenir_auth_atlanir(client, env):
    """Önceki çağrı Auth kaydını silmiş: get_user UserNotFound → 200 (tekrarlanabilir)."""
    env.real_session = True
    env.user_state = "ok"
    assert _post(client).status_code == 200
    assert env.calls[-1] == ("auth", UID)

    env.calls.clear()
    env.user_state = "yok"
    r = _post(client)
    assert r.status_code == 200
    assert r.json() == {"silindi": True}
    assert env.calls == [
        ("recursive_delete", f"users/{UID}"),
        ("delete", f"siralama/{UID}"),
    ]


@pytest.mark.parametrize("durum", ["iptal", "devre_disi", "suresi_dolmus", "gecersiz"])
def test_gercek_zincir_iptal_devre_disi_gecersiz_401(client, env, durum):
    env.real_session = True
    env.user_state = durum
    r = _post(client)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "oturum_gecersiz"
    assert env.calls == []


@pytest.mark.parametrize("durum", ["ag", "sertifika"])
def test_gercek_zincir_ag_ve_sertifika_hatasi_502_silme_yok(client, env, durum):
    env.real_session = True
    env.user_state = durum
    r = _post(client)
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "upstream_error"
    assert env.calls == []


def test_gercek_zincir_saglam_oturum_silmeye_izin_verir(client, env):
    env.real_session = True
    assert _post(client).status_code == 200
    assert [c[0] for c in env.calls] == ["recursive_delete", "delete", "auth"]


# --- Düşen yazmalar (on_write_error) ------------------------------------------


def test_dusen_yazma_502_kismi_auth_ve_siralama_silinmez(client, env, audit_lines):
    env.dropped = True  # SDK istisna fırlatmadı, kalıntı kontrolü de temiz görünüyor
    r = _post(client)
    assert r.status_code == 502
    assert env.calls == [("recursive_delete", f"users/{UID}")]
    assert json.loads(audit_lines[0])["sonuc"] == "kismi"


def test_yazma_hatasi_callback_deneme_sinirini_korur():
    toplanan: list = []
    kayit = {}
    db = SimpleNamespace(
        bulk_writer=lambda options: SimpleNamespace(
            on_write_error=lambda cb: kayit.setdefault("cb", cb)
        )
    )
    svc._serial_bulk_writer(db, toplanan)
    cb = kayit["cb"]
    assert cb(SimpleNamespace(attempts=1), None) is True  # yeniden dene
    assert cb(SimpleNamespace(attempts=14), None) is True
    assert toplanan == []
    assert cb(SimpleNamespace(attempts=15), None) is False  # sınır aşıldı → toplanır
    assert len(toplanan) == 1


def test_id_token_yalniz_hesap_silme_bagimliliginda_state_e_yazilir(env, monkeypatch):
    istek = SimpleNamespace(client=None, state=SimpleNamespace())
    firebase_auth.require_user(istek, authorization=f"Bearer {UID}")
    assert not hasattr(istek.state, "id_token")
    assert istek.state.uid == UID

    istek2 = SimpleNamespace(client=None, state=SimpleNamespace())
    assert firebase_auth.require_recent_user(istek2, authorization=f"Bearer {UID}") == UID
    assert istek2.state.id_token == UID


# --- Gizlilik: denetim kaydı ve log -------------------------------------------


def test_denetim_kaydinda_ham_uid_ve_eposta_yok(client, env, audit_lines):
    assert _post(client).status_code == 200
    assert len(audit_lines) == 1
    rec = json.loads(audit_lines[0])
    assert rec["event"] == "hesap_sil"
    assert rec["sonuc"] == "basarili"
    assert rec["uid_hash"] == svc.uid_hash(UID)
    assert isinstance(rec["sure_ms"], int)
    assert UID not in audit_lines[0]
    assert EMAIL not in audit_lines[0]


def test_hata_denetimi_ve_loglarda_ham_uid_yok(client, env, audit_lines, capsys, caplog):
    env.fail_on = "recursive_delete"  # istisna metni uid içerir
    with caplog.at_level(logging.DEBUG):
        assert _post(client).status_code == 502
    rec = json.loads(audit_lines[0])
    assert rec["sonuc"] == "upstream_error"
    cikti = capsys.readouterr()
    toplam = cikti.out + cikti.err + caplog.text + audit_lines[0]
    assert UID not in toplam
    assert EMAIL not in toplam


def test_denetim_ip_xff_en_sagdaki_guvenilir_hop(client, env, audit_lines):
    _post(client, extra_headers={"X-Forwarded-For": "6.6.6.6, 203.0.113.7"})
    assert json.loads(audit_lines[0])["ip"] == "203.0.113.7"


# --- Hız sınırı ---------------------------------------------------------------


def test_kullanici_basina_saatte_5(client, env):
    kodlar = [_post(client).status_code for _ in range(6)]
    assert kodlar == [200, 200, 200, 200, 200, 429]
    # Başka kullanıcı etkilenmez
    assert _post(client, token="baska_kullanici").status_code == 200


def test_ip_basina_limit(client, env):
    kodlar = [_post(client, token=f"kullanici_{i}").status_code for i in range(11)]
    assert kodlar == [200] * 10 + [429]


# --- Sapma koruması -----------------------------------------------------------


KULLANICI_VERISI_DEGIL: set[str] = set()  # üst düzey, uid'siz/ortak koleksiyonlar (şu an yok)


def _toplevel_collections(rules_text: str) -> set[str]:
    """`match /databases/{db}/documents` altındaki TÜM üst düzey `match /<kol>...`
    koleksiyonları (joker adından bağımsız; `{document=**}` genel kuralı hariç).
    İç içe alt koleksiyonlar sayılmaz."""
    metin = re.sub(r"//[^\n]*", "", rules_text)
    derinlik = 0
    belgeler_derinligi: int | None = None
    bulunan: set[str] = set()
    for satir in metin.splitlines():
        s = satir.strip()
        if "/documents" in s and s.startswith("match") and belgeler_derinligi is None:
            belgeler_derinligi = derinlik
        m = re.match(r"match\s+/(\w+)(?:/\{[^}]*\})?\s*\{", s)
        if m and belgeler_derinligi is not None and derinlik == belgeler_derinligi + 1:
            bulunan.add(m.group(1))
        sade = re.sub(r"\{[^{}]*\}", "", s)  # {uid} gibi joker parçaları sayma
        derinlik += sade.count("{") - sade.count("}")
    return bulunan


def _sinifsiz(bulunan: set[str]) -> set[str]:
    return bulunan - set(svc.UID_KOLEKSIYONLARI) - KULLANICI_VERISI_DEGIL


def test_ayristirici_yeni_koleksiyonu_yakalar():
    kurallar = """
    service cloud.firestore {
      match /databases/{database}/documents {
        match /users/{uid} {
          match /tercih/{code} { allow read: if true; }
        }
        match /bildirim/{kullaniciId} { allow read: if true; }
        match /yeni/{uid} { allow read: if true; }
        match /{document=**} { allow read: if false; }
      }
    }
    """
    bulunan = _toplevel_collections(kurallar)
    assert bulunan == {"users", "bildirim", "yeni"}
    assert _sinifsiz(bulunan) == {"bildirim", "yeni"}


def test_firestore_kurallarindaki_ust_duzey_koleksiyonlar_siniflandirilmis():
    """SAPMA KORUMASI: kurallara yeni bir üst düzey koleksiyon eklenirse (joker adı
    ne olursa olsun) ya `UID_KOLEKSIYONLARI`'na (silme akışı güncellenerek) ya da
    `KULLANICI_VERISI_DEGIL`'e (bilinçli karar) eklenmeden bu test KIRILIR.

    `users` ÖZYİNELEMELİ silinir (recursive_delete) → altındaki 19 alt koleksiyon
    ve iç içe `sessions/*/messages` listede tutulmadan otomatik kapsanır.
    """
    bulunan = _toplevel_collections(RULES_PATH.read_text(encoding="utf-8"))
    assert {"users", "siralama"} <= bulunan, "ayrıştırıcı kuralları okuyamadı"
    assert _sinifsiz(bulunan) == set(), "sınıflandırılmamış üst düzey koleksiyon"
    assert set(svc.UID_KOLEKSIYONLARI) <= bulunan  # listede kuralsız koleksiyon kalmasın


def test_silme_akisi_her_uid_koleksiyonunu_kapsar(client, env):
    """UID_KOLEKSIYONLARI'ndaki her koleksiyon için silme çağrısı yapılır."""
    assert _post(client).status_code == 200
    silinen = {c[1].split("/")[0] for c in env.calls if c[0] in ("recursive_delete", "delete")}
    assert silinen == set(svc.UID_KOLEKSIYONLARI)
