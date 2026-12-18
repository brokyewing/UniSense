"""IE-038 — KVKK: silinen kullanıcının denetim/analitik izleri (ağsız testler).

Gerçek Firebase, LLM/embedding ve PostHog'a istek YOK: hepsi sahtedir.
Denetim kaydı gerçek `audit()` ile üretilir, dosya yerine bellekteki işleyiciye yazılır.
"""
import hashlib
import hmac
import json
import logging
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from unisense.api.middleware import error_handler, rate_limit
from unisense.api.v1 import routes
from unisense.application.services import account_deletion_service as svc
from unisense.core.config import get_settings
from unisense.security import audit_log, firebase_auth

# google-auth/grpc kurulum uyarısı (üçüncü taraf): firestore içe aktarımı tetikler
pytestmark = pytest.mark.filterwarnings("ignore:grpcio:FutureWarning")

UID = "uid_gizli_KVKK_42"
SORGU = "bogazici bilgisayar taban siralamasi kac"
SECRET = "ie038-test-anahtari"
NOW = 1_800_000_000.0
POSTHOG_HOST = "https://eu.posthog.com"
POSTHOG_PROJ = "4242"
POSTHOG_KEY = "phx_test_anahtar"


def _tuzsuz_sha16(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:16]


def _hmac_hex(secret: str, value: str) -> str:
    return hmac.new(
        secret.encode("utf-8"), value.encode("utf-8"), hashlib.sha256
    ).hexdigest()[:16]


# --- Sahteler -----------------------------------------------------------------


class _Ref:
    def __init__(self, db, path):
        self.db, self.path = db, path

    def delete(self):
        self.db.calls.append(("delete", self.path))

    def document(self, doc_id):
        return _Ref(self.db, f"{self.path}/{doc_id}")

    def get(self):
        return SimpleNamespace(exists=False)

    def collections(self):
        return iter([])


class _DB:
    def __init__(self, calls):
        self.calls = calls

    def collection(self, name):
        return _Ref(self, name)

    def bulk_writer(self, options=None):
        return SimpleNamespace(options=options, on_write_error=lambda cb: None)

    def recursive_delete(self, ref, *, bulk_writer=None):
        from google.cloud.firestore_v1.bulk_writer import SendMode

        assert bulk_writer is not None
        assert bulk_writer.options.mode == SendMode.serial
        self.calls.append(("recursive_delete", ref.path))


class Env:
    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.kullanici_yok = False  # Auth kullanıcısı zaten silinmiş


@pytest.fixture(autouse=True)
def _ayarlar_temiz():
    get_settings.cache_clear()
    yield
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
def env(monkeypatch):
    e = Env()
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    monkeypatch.setenv("SECURITY_REQUIRE_API_KEY", "false")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "unisense-test")
    monkeypatch.setenv("AUDIT_HASH_SECRET", SECRET)
    monkeypatch.setenv("POSTHOG_API_HOST", POSTHOG_HOST)
    monkeypatch.delenv("POSTHOG_PROJECT_ID", raising=False)
    monkeypatch.delenv("POSTHOG_PERSONAL_API_KEY", raising=False)
    get_settings.cache_clear()

    monkeypatch.setattr(firebase_auth, "_now", lambda: NOW)
    monkeypatch.setattr(
        firebase_auth,
        "_verify_token",
        lambda token, project_id: {"sub": token, "auth_time": NOW - 60},
    )

    # /ask: gerçek LLM/embedding çağrısı YOK
    monkeypatch.setattr(routes, "get_vector_store", lambda: SimpleNamespace(count=lambda: 1))

    class _FakeAsk:
        def execute(self, query, user_context=None):
            from unisense.domain.models import Answer

            return Answer(query=query.text, text="kisa cevap", total_latency_ms=1)

    monkeypatch.setattr(routes, "ask_service_dep", lambda: _FakeAsk())

    # Hesap silme: gerçek Firestore/Auth YOK
    monkeypatch.setattr(
        svc, "get_firebase_app", lambda: SimpleNamespace(project_id="unisense-test")
    )
    monkeypatch.setattr(svc, "_firestore_client", lambda app: _DB(e.calls))
    monkeypatch.setattr(
        svc,
        "_verify_session",
        lambda token, app: None if e.kullanici_yok else {"sub": token, "uid": token},
    )

    def fake_delete_auth(uid, app):
        e.calls.append(("auth", uid))
        return True

    monkeypatch.setattr(svc, "_delete_auth_user", fake_delete_auth)
    rate_limit.limiter.reset()
    yield e
    rate_limit.limiter.reset()


@pytest.fixture
def client(env, audit_lines):
    app = FastAPI()
    rate_limit.install(app)
    error_handler.install(app)
    app.include_router(routes.router)
    return TestClient(app, raise_server_exceptions=False)


def _ask(client, token=UID, query=SORGU):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.post("/api/v1/ask", headers=headers, json={"query": query})


def _hesap_sil(client, token=UID):
    return client.post("/api/v1/hesap/sil", headers={"Authorization": f"Bearer {token}"})


def _posthog_ac(monkeypatch, yanit=None, hata=None):
    """`httpx.post` sahtesi: çağrıları toplar, ağa çıkmaz."""
    cagrilar: list[dict] = []

    def fake_post(url, **kw):
        cagrilar.append({"url": url, **kw})
        if hata is not None:
            raise hata
        return yanit(url)

    monkeypatch.setattr(httpx, "post", fake_post)
    return cagrilar


def _ok202(url):
    return httpx.Response(202, request=httpx.Request("POST", url))


def _posthog_ayarla(monkeypatch, proje=POSTHOG_PROJ, anahtar=POSTHOG_KEY):
    if proje is not None:
        monkeypatch.setenv("POSTHOG_PROJECT_ID", proje)
    if anahtar is not None:
        monkeypatch.setenv("POSTHOG_PERSONAL_API_KEY", anahtar)
    get_settings.cache_clear()


# --- Anahtarlı özetler --------------------------------------------------------


def test_uid_hash_anahtarli_hmac(monkeypatch):
    monkeypatch.setenv("AUDIT_HASH_SECRET", SECRET)
    get_settings.cache_clear()
    ozet = audit_log.uid_hash(UID)
    assert ozet == _hmac_hex(SECRET, UID)
    assert len(ozet) == 16
    assert all(c in "0123456789abcdef" for c in ozet)
    assert audit_log.uid_hash(UID) == ozet  # aynı girdi → kararlı
    assert ozet != _tuzsuz_sha16(UID)
    assert svc.uid_hash(UID) == ozet  # sarmalayıcı aynı tek kaynağı çağırır

    monkeypatch.setenv("AUDIT_HASH_SECRET", "farkli-anahtar")
    get_settings.cache_clear()
    assert audit_log.uid_hash(UID) != ozet

    monkeypatch.setenv("AUDIT_HASH_SECRET", "")
    get_settings.cache_clear()
    assert audit_log.uid_hash(UID) != _tuzsuz_sha16(UID)
    assert audit_log.uid_hash(UID) != ozet


def test_audit_sorgu_ozeti_anahtarli_hmac(audit_lines, monkeypatch):
    monkeypatch.setenv("AUDIT_HASH_SECRET", SECRET)
    get_settings.cache_clear()
    audit_log.audit("ask_query", query=SORGU)
    rec = json.loads(audit_lines[0])
    assert rec["query_hash"] == _hmac_hex(SECRET, SORGU)
    assert rec["query_hash"] != _tuzsuz_sha16(SORGU)
    assert rec["query_len"] == len(SORGU)
    assert SORGU not in audit_lines[0]


def test_ask_denetimi_uid_hash_tasir_ham_uid_yok(client, env, audit_lines):
    r = _ask(client)
    assert r.status_code == 200
    kayitlar = [json.loads(s) for s in audit_lines]
    ask_kayitlari = [k for k in kayitlar if k["event"] == "ask_query"]
    assert len(ask_kayitlari) == 1
    rec = ask_kayitlari[0]
    assert rec["uid_hash"] == audit_log.uid_hash(UID)
    assert "uid" not in rec
    assert rec["query_hash"] == _hmac_hex(SECRET, SORGU)
    assert UID not in audit_lines[0]
    assert SORGU not in audit_lines[0]


def test_hesap_sil_denetimi_uid_hash_ham_uid_yok(client, env, audit_lines):
    r = _hesap_sil(client)
    assert r.status_code == 200
    rec = json.loads(audit_lines[0])
    assert rec["event"] == "hesap_sil"
    assert rec["uid_hash"] == audit_log.uid_hash(UID)
    assert rec["uid_hash"] != _tuzsuz_sha16(UID)
    assert rec["posthog"] == "atlandi"
    assert UID not in audit_lines[0]
    assert _tuzsuz_sha16(UID) not in audit_lines[0]


# --- PostHog (en iyi çaba) ----------------------------------------------------


def test_posthog_ayarsiz_atlandi_ve_cagri_yok(client, env, audit_lines, monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: pytest.fail("httpx.post çağrılmamalı"))
    assert svc._delete_posthog_person(UID) == "atlandi"
    r = _hesap_sil(client)
    assert r.status_code == 200
    assert json.loads(audit_lines[0])["posthog"] == "atlandi"
    assert UID not in audit_lines[0]


def test_posthog_eksik_yapilandirma_atlandi_ve_cagri_yok(client, env, audit_lines, monkeypatch):
    _posthog_ayarla(monkeypatch, proje=POSTHOG_PROJ, anahtar=None)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: pytest.fail("httpx.post çağrılmamalı"))
    r = _hesap_sil(client)
    assert r.status_code == 200
    assert json.loads(audit_lines[0])["posthog"] == "atlandi"


def test_posthog_202_silindi(client, env, audit_lines, monkeypatch):
    _posthog_ayarla(monkeypatch)
    cagrilar = _posthog_ac(monkeypatch, yanit=_ok202)
    r = _hesap_sil(client)
    assert r.status_code == 200
    assert len(cagrilar) == 1
    c = cagrilar[0]
    assert c["url"] == f"{POSTHOG_HOST}/api/projects/{POSTHOG_PROJ}/persons/bulk_delete/"
    assert c["headers"]["Authorization"] == f"Bearer {POSTHOG_KEY}"
    assert c["json"] == {
        "distinct_ids": [UID],
        "delete_events": True,
        "delete_recordings": True,
    }
    assert c["timeout"] == 10
    rec = json.loads(audit_lines[0])
    assert rec["event"] == "hesap_sil"
    assert rec["sonuc"] == "basarili"
    assert rec["posthog"] == "silindi"
    assert UID not in audit_lines[0]


def test_posthog_500_silme_yine_200_ve_hata(client, env, audit_lines, monkeypatch, capsys):
    _posthog_ayarla(monkeypatch)
    cagrilar = _posthog_ac(
        monkeypatch,
        yanit=lambda url: httpx.Response(500, request=httpx.Request("POST", url)),
    )
    r = _hesap_sil(client)
    assert r.status_code == 200
    assert r.json() == {"silindi": True}
    assert len(cagrilar) == 1
    rec = json.loads(audit_lines[0])
    assert rec["sonuc"] == "basarili"
    assert rec["posthog"] == "hata"
    cikti = capsys.readouterr()
    loglar = cikti.out + cikti.err
    assert "hesap_sil_posthog_hata" in loglar
    assert UID not in loglar + audit_lines[0]


def test_posthog_ag_hatasi_silme_yine_200_ve_hata(client, env, audit_lines, monkeypatch, capsys):
    _posthog_ayarla(monkeypatch)
    _posthog_ac(
        monkeypatch,
        hata=httpx.ConnectError("ag yok", request=httpx.Request("POST", POSTHOG_HOST)),
    )
    r = _hesap_sil(client)
    assert r.status_code == 200
    rec = json.loads(audit_lines[0])
    assert rec["sonuc"] == "basarili"
    assert rec["posthog"] == "hata"
    cikti = capsys.readouterr()
    loglar = cikti.out + cikti.err
    assert "ConnectError" in loglar
    assert UID not in loglar + audit_lines[0]


def test_auth_kullanici_yokken_tekrar_silme_posthogu_yine_cagirir(
    client, env, audit_lines, monkeypatch
):
    env.kullanici_yok = True
    _posthog_ayarla(monkeypatch)
    cagrilar = _posthog_ac(monkeypatch, yanit=_ok202)
    assert _hesap_sil(client).status_code == 200
    assert _hesap_sil(client).status_code == 200
    assert len(cagrilar) == 2
    assert ("auth", UID) not in env.calls
    assert [json.loads(s)["posthog"] for s in audit_lines] == ["silindi", "silindi"]
