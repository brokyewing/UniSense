"""Programatik SEO servisleri ve GET uç noktaları testleri (LGS il, Üniversite il, Bölüm VS)."""
from __future__ import annotations

import pytest
from starlette.requests import Request

from unisense.api.v1.routes import (
    bolum_karsilastir_detay,
    bolum_karsilastir_liste,
    lgs_il_detay,
    lgs_sehirler,
    universiteler_il_detay,
    universiteler_sehirler,
)
from unisense.application.services.guide_service import GuideService
from unisense.application.services.lgs_service import LgsService
from unisense.domain.exceptions import NotFoundError


def _req(path: str) -> Request:
    return Request({"type": "http", "method": "GET", "path": path, "headers": []})


def test_lgs_city_list_and_detail():
    svc = LgsService()
    cities = svc.il_listesi()
    assert len(cities) == 81
    slugs = {c["slug"] for c in cities}
    assert {"istanbul", "ankara", "izmir"}.issubset(slugs)

    ist = svc.il_detay("istanbul")
    assert ist is not None
    assert ist["toplam_lise"] > 10
    assert ist["en_iyi_yuzdelik"] is not None
    assert len(ist["liseler"]) == ist["toplam_lise"]
    assert svc.il_detay("olmayan-bir-il") is None


def test_guide_popular_comparisons_and_compare_detail():
    svc = GuideService()
    pairs = svc.list_popular_comparisons()
    assert len(pairs) == 20
    assert any(p["vs_slug"] == "bilgisayar-muhendisligi-vs-yazilim-muhendisligi" for p in pairs)

    cmp_res = svc.compare_guides("bilgisayar-muhendisligi-vs-yazilim-muhendisligi")
    assert cmp_res is not None
    assert cmp_res["a"]["program_count"] > 0
    assert cmp_res["b"]["program_count"] > 0
    assert len(cmp_res["sample_compare_codes"]) >= 2
    assert svc.compare_guides("gecersiz-slug") is None
    assert svc.compare_guides("tip-vs-olmayan-bolum") is None


def test_university_cities_and_detail():
    svc = GuideService()
    listing = svc.list_university_cities()
    assert listing["total_cities"] >= 81
    slugs = {c["slug"] for c in listing["items"]}
    assert {"ankara", "istanbul", "izmir"}.issubset(slugs)

    ank = svc.get_university_city("ankara")
    assert ank is not None
    assert ank["uni_count"] >= 10
    assert len(ank["top_programs"]) > 0
    assert svc.get_university_city("olmayan-sehir") is None


def test_seo_routes_return_200_and_404():
    lgs_svc = LgsService()
    guide_svc = GuideService()

    assert len(lgs_sehirler(_req("/api/v1/lgs/sehirler"), svc=lgs_svc)["items"]) == 81
    assert lgs_il_detay(_req("/api/v1/lgs/il/ankara"), "ankara", svc=lgs_svc)["slug"] == "ankara"
    with pytest.raises(NotFoundError) as exc1:
        lgs_il_detay(_req("/api/v1/lgs/il/yok"), "yok", svc=lgs_svc)
    assert exc1.value.http_status == 404
    assert exc1.value.code == "not_found"

    assert universiteler_sehirler(_req("/api/v1/universiteler"), svc=guide_svc)["total_cities"] >= 81
    assert universiteler_il_detay(_req("/api/v1/universiteler/izmir"), "izmir", svc=guide_svc)["slug"] == "izmir"
    with pytest.raises(NotFoundError) as exc2:
        universiteler_il_detay(_req("/api/v1/universiteler/yok"), "yok", svc=guide_svc)
    assert exc2.value.http_status == 404
    assert exc2.value.code == "not_found"

    assert len(bolum_karsilastir_liste(_req("/api/v1/bolum-karsilastir"), svc=guide_svc)["items"]) == 20
    vs_out = bolum_karsilastir_detay(_req("/api/v1/bolum-karsilastir/tip-vs-dis-hekimligi"), "tip-vs-dis-hekimligi", svc=guide_svc)
    assert vs_out["a"]["name"] == "Tıp"
    with pytest.raises(NotFoundError) as exc3:
        bolum_karsilastir_detay(_req("/api/v1/bolum-karsilastir/x"), "x", svc=guide_svc)
    assert exc3.value.http_status == 404
    assert exc3.value.code == "not_found"


def test_live_data_router_regressions():
    """Canlı veri yönlendiricilerinde yakalanan 0-sonuç hatalarına karşı regresyon testi."""
    from unisense.application.services import intent_router as ir
    from unisense.application.services.recommendation_service import detect_universities
    from unisense.core.di import get_recommendation_service

    # 1) 'devlet' ve 81 il kelimesi yabancı devlet üniversitesine ('301240') yanlış eşleşmemeli
    q_ist = "İstanbul devlet üniversiteleri tıp taban puanları"
    assert detect_universities(q_ist) == []
    intent_ist = ir.extract_intent(q_ist)
    assert intent_ist is not None
    assert intent_ist["uni_types"] == ["Devlet"]
    listing = ir.build_listing_context(intent_ist, get_recommendation_service())
    assert "İSTANBUL — Devlet" in listing
    assert "• [" in listing

    # 2) LGS tür kodu ('fen'/'anadolu') ve yüzdeliksiz varsayılan elit lise sıralaması
    lgs_yuz = ir.build_lgs_context("Ankara'da %3 yüzdelikle hangi fen veya anadolu liseleri gelir?")
    assert "• " in lgs_yuz
    lgs_def = ir.build_lgs_context("İstanbul'daki en iyi fen liseleri hangileri?")
    assert "genel referans eşik" in lgs_def
    assert "• " in lgs_def

    # 3) Kariyer yönlendiricisi geçerli BOLUM_ETIKETLER kodlarıyla ve kamu/savunma fallback'iyle >0 ilan döndürmeli
    kar_kamu = ir.build_kariyer_context("Güncel kamu personel alımı ilanları neler?")
    assert "Eşleşen: 0" not in kar_kamu
    assert "• [" in kar_kamu
    kar_sav = ir.build_kariyer_context("Savunma sanayii mühendis iş ilanları var mı?")
    assert "Eşleşen: 0" not in kar_sav
    assert "• [" in kar_sav

    # 4) 2027 sınav takvimi etkinlikleri gelmeli
    takvim = ir.build_takvim_context("2027 YKS ve KPSS başvuruları ne zaman?")
    assert "2027-" in takvim
    assert "• " in takvim

    # 5) AYT Türev özet kartı, Bölüm VS karşılaştırması ve İl Üniversite rehberi context'e girmeli
    ozet_tur = ir.build_guide_ozet_context("Türev kuralları formül özeti verir misin?")
    assert "/ozet/turev-kurallari" in ozet_tur
    vs_ctx = ir.build_guide_ozet_context("Bilgisayar mühendisliği mi yazılım mühendisliği mi seçmeliyim?")
    assert "BÖLÜM KARŞILAŞTIRMA VERİSİ" in vs_ctx
    assert "/bolum-karsilastir/bilgisayar-muhendisligi-vs-yazilim-muhendisligi" in vs_ctx
    city_ctx = ir.build_guide_ozet_context("Ankara'daki üniversiteler hangileri?")
    assert "ANKARA ÜNİVERSİTELERİ REHBERİ" in city_ctx
    assert "/universiteler/ankara" in city_ctx


def test_preferences_resolve_all_exams_query_and_order():
    """POST /preferences/resolve tüm sınavlarda kelime sırasından bağımsız gerçek kayıt döndürmeli."""
    from unisense.api.v1.routes import preferences_resolve
    from unisense.api.v1.schemas import PreferenceResolveRequest
    from unisense.core.di import get_recommendation_service

    rec_svc = get_recommendation_service()

    yks = preferences_resolve(
        _req("/api/v1/preferences/resolve"),
        PreferenceResolveRequest(sinav="YKS", query="Boğaziçi Bilgisayar"),
        rec_svc=rec_svc,
    )
    assert len(yks.items) >= 1
    assert yks.items[0].get("department_code")
    assert "BOĞAZİÇİ" in yks.items[0].get("university_name", "").upper()

    kpss = preferences_resolve(
        _req("/api/v1/preferences/resolve"),
        PreferenceResolveRequest(sinav="KPSS", query="Ankara Mühendis"),
        rec_svc=rec_svc,
    )
    assert len(kpss.items) >= 1
    assert kpss.items[0].get("kadro_kodu")

    dgs = preferences_resolve(
        _req("/api/v1/preferences/resolve"),
        PreferenceResolveRequest(sinav="DGS", query="İstanbul Bilgisayar"),
        rec_svc=rec_svc,
    )
    assert len(dgs.items) >= 1

    tus = preferences_resolve(
        _req("/api/v1/preferences/resolve"),
        PreferenceResolveRequest(sinav="TUS", query="Hacettepe Çocuk"),
        rec_svc=rec_svc,
    )
    assert len(tus.items) >= 1

    lgs = preferences_resolve(
        _req("/api/v1/preferences/resolve"),
        PreferenceResolveRequest(sinav="LGS", query="Galatasaray İstanbul"),
        rec_svc=rec_svc,
    )
    assert len(lgs.items) >= 1
