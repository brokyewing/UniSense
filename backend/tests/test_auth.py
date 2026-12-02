"""Kimlik doğrulama testleri — Firebase token dependency davranışı."""
from types import SimpleNamespace

import pytest

from unisense.core.config import get_settings
from unisense.domain.exceptions import AuthenticationError
from unisense.security.firebase_auth import require_user


def _fake_request():
    return SimpleNamespace(client=None, state=SimpleNamespace())


@pytest.fixture(autouse=True)
def _reset_settings_cache():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_auth_disabled_returns_none(monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "false")
    assert require_user(_fake_request(), authorization=None) is None


def test_auth_enabled_missing_header_raises_401(monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    with pytest.raises(AuthenticationError):
        require_user(_fake_request(), authorization=None)


def test_auth_enabled_wrong_scheme_raises_401(monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    with pytest.raises(AuthenticationError):
        require_user(_fake_request(), authorization="Basic dXNlcjpwYXNz")


def test_auth_enabled_valid_bearer_returns_uid_and_sets_state(monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "unisense-13634")
    monkeypatch.setattr("unisense.security.firebase_auth._get_certs", lambda: {"kid1": "CERT"})
    monkeypatch.setattr(
        "google.auth.jwt.decode",
        lambda token, certs, audience: {
            "iss": f"https://securetoken.google.com/{audience}",
            "sub": "user_uid_42",
            "email": "aday@example.com",
        },
    )
    req = _fake_request()
    uid = require_user(req, authorization="Bearer fake.jwt.token")
    assert uid == "user_uid_42"
    assert req.state.uid == "user_uid_42"


def test_auth_enabled_wrong_issuer_or_missing_sub_raises_401(monkeypatch):
    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "unisense-13634")
    monkeypatch.setattr("unisense.security.firebase_auth._get_certs", lambda: {"kid1": "CERT"})

    monkeypatch.setattr(
        "google.auth.jwt.decode",
        lambda token, certs, audience: {
            "iss": "https://evil.example/unisense-13634",
            "sub": "user_uid_42",
        },
    )
    with pytest.raises(AuthenticationError):
        require_user(_fake_request(), authorization="Bearer bad.iss.token")

    monkeypatch.setattr(
        "google.auth.jwt.decode",
        lambda token, certs, audience: {
            "iss": f"https://securetoken.google.com/{audience}",
            "sub": "",
        },
    )
    with pytest.raises(AuthenticationError):
        require_user(_fake_request(), authorization="Bearer empty.sub.token")


def test_ask_endpoint_e2e_auth_and_hallucinated_code_strip(monkeypatch):
    from fastapi.testclient import TestClient

    from unisense.domain.models import Answer, Chunk, CoachAction
    from unisense.main import create_app

    monkeypatch.setenv("SECURITY_REQUIRE_AUTH", "true")
    monkeypatch.setenv("SECURITY_REQUIRE_API_KEY", "false")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "unisense-13634")
    get_settings.cache_clear()

    client = TestClient(create_app())

    r_unauth = client.post(
        "/api/v1/ask",
        json={"query": "Boğaziçi bilgisayar taban sıralaması kaç?"},
    )
    assert r_unauth.status_code == 401

    monkeypatch.setattr("unisense.security.firebase_auth._get_certs", lambda: {"kid1": "CERT"})
    monkeypatch.setattr(
        "google.auth.jwt.decode",
        lambda token, certs, audience: {
            "iss": f"https://securetoken.google.com/{audience}",
            "sub": "uid_e2e_99",
        },
    )
    monkeypatch.setattr(
        "unisense.api.v1.routes.get_vector_store",
        lambda: SimpleNamespace(count=lambda: 24706),
    )

    class _FakeAskService:
        def execute(self, query, user_context=None):
            return Answer(
                query=query.text,
                text="Boğaziçi Bilgisayar [102210277] geçen yıl yüksek kapattı; uydurma [999999999] kodu elenmeli.",
                docs=[
                    Chunk(
                        chunk_id="c1",
                        content="Boğaziçi Üniversitesi Bilgisayar Mühendisliği (İngilizce) taban verisi",
                        department_code="102210277",
                        university_code="1022",
                        source="YÖK Atlas 2026",
                    )
                ],
                total_latency_ms=12,
                actions=[
                    CoachAction(
                        type="set_daily_goal",
                        label="Günlük 40 soru",
                        auto_apply=True,
                        payload={"sinav": "YKS", "gunluk_soru": 40},
                    )
                ],
            )

    monkeypatch.setattr("unisense.api.v1.routes.ask_service_dep", lambda: _FakeAskService())

    r_ok = client.post(
        "/api/v1/ask",
        headers={"Authorization": "Bearer valid.jwt.token"},
        json={"query": "Boğaziçi bilgisayar taban sıralaması kaç?"},
    )
    assert r_ok.status_code == 200
    data = r_ok.json()
    assert "102210277" in data["text"]
    assert "999999999" not in data["text"]
    assert "BOĞAZİÇİ" in data["docs"][0]["university_name"].upper()
    assert data["actions"][0]["type"] == "set_daily_goal"
