"""Veri dosyası yokken 404 değil 503 `hizmet_hazir_degil`; NotFoundError gövde sözleşmesi.

TAKİP-404: `dept_guides.json` / `lgs_liseler.json` yokken her slug 404 dönüyordu ve
istemci bunu "kayıt yok" sayıp `noindex` koyuyordu. Artık veri yoksa 503, gerçek
kayıt yoksa 404 `error.code == "not_found"` + geriye uyumlu `detail`.
"""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import Request

from unisense.api.middleware import error_handler, rate_limit
from unisense.api.v1 import routes
from unisense.application.services import guide_service, lgs_service
from unisense.application.services.guide_service import GuideService
from unisense.application.services.lgs_service import LgsService
from unisense.domain.exceptions import NotFoundError, ServiceNotReadyError


def _bos_ayar(monkeypatch, tmp_path) -> None:
    """`get_settings().project_root` → boş geçici dizin (veri dosyası yok)."""
    bos = SimpleNamespace(project_root=str(tmp_path))
    monkeypatch.setattr(guide_service, "get_settings", lambda: bos)
    monkeypatch.setattr(lgs_service, "get_settings", lambda: bos)


def _temizle() -> None:
    guide_service._load_guides.cache_clear()
    lgs_service._load.cache_clear()


@pytest.fixture
def bos_veri(monkeypatch, tmp_path):
    """Veri dosyaları yokken ortam; sonunda gerçek veri cache'i tazelenir."""
    _bos_ayar(monkeypatch, tmp_path)
    _temizle()
    yield tmp_path
    monkeypatch.undo()
    _temizle()


def _app_with_routes() -> TestClient:
    app = FastAPI()
    rate_limit.install(app)
    error_handler.install(app)
    app.include_router(routes.router)

    @app.get("/_test/503")
    def _503():
        raise ServiceNotReadyError("Bölüm rehberi verisi yüklenemedi")

    @app.get("/_test/404")
    def _404():
        raise NotFoundError("x")

    return TestClient(app, raise_server_exceptions=False)


def test_guide_service_veri_yokken_503(bos_veri):
    svc = GuideService()
    for cagri in (
        lambda: svc.get_guide("tip"),
        svc.list_guides,
        svc.list_popular_comparisons,
        lambda: svc.compare_guides("tip-vs-dis-hekimligi"),
    ):
        with pytest.raises(ServiceNotReadyError) as exc:
            cagri()
        assert exc.value.code == "hizmet_hazir_degil"
        assert exc.value.http_status == 503
        assert "Bölüm rehberi verisi" in exc.value.message


def test_lgs_service_veri_yokken_503_ve_sonra_calisir(monkeypatch, tmp_path):
    _bos_ayar(monkeypatch, tmp_path)
    _temizle()
    try:
        svc = LgsService()
        for cagri in (svc.iller, svc.il_listesi, lambda: svc.il_detay("ankara")):
            with pytest.raises(ServiceNotReadyError) as exc:
                cagri()
            assert exc.value.code == "hizmet_hazir_degil"
            assert exc.value.http_status == 503
            assert "LGS lise verisi" in exc.value.message

        # Boş sonuç cache'lenmez: ayarlar geri gelince (cache temizlikten sonra) çalışır.
        monkeypatch.undo()
        _temizle()
        detay = svc.il_detay("ankara")
        assert detay is not None
        assert detay["slug"] == "ankara"
    finally:
        _temizle()


def test_domain_error_govdesi_detail_ve_error():
    client = _app_with_routes()

    r = client.get("/_test/503")
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "hizmet_hazir_degil"
    assert body["error"]["message"] == "Bölüm rehberi verisi yüklenemedi"
    assert body["detail"] == "Bölüm rehberi verisi yüklenemedi"

    r = client.get("/_test/404")
    assert r.status_code == 404
    body = r.json()
    assert body["error"]["code"] == "not_found"
    assert body["detail"] == "x"


def test_bolum_detay_bilinmeyen_slug_not_found_error():
    req = Request({"type": "http", "method": "GET", "path": "/api/v1/bolum/yok", "headers": []})
    with pytest.raises(NotFoundError) as exc:
        routes.bolum_detay(req, "olmayan-bolum", svc=GuideService())
    assert exc.value.http_status == 404
    assert exc.value.code == "not_found"
    assert exc.value.message == "Bölüm rehberi bulunamadı"


def test_router_bilinmeyen_slug_404_not_found_govdesi():
    client = _app_with_routes()
    r = client.get("/api/v1/bolum/olmayan-bolum")
    assert r.status_code == 404
    body = r.json()
    assert body["error"]["code"] == "not_found"
    assert body["detail"] == "Bölüm rehberi bulunamadı"


def test_router_veri_yokken_503_hizmet_hazir_degil(bos_veri):
    client = _app_with_routes()

    r = client.get("/api/v1/bolum/tip")
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "hizmet_hazir_degil"
    assert body["detail"]

    r = client.get("/api/v1/lgs/il/ankara")
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "hizmet_hazir_degil"
    assert body["detail"]
