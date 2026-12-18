"""Bölüm rehberi servisi — gezilebilir /bolum katalog + detay.

dept_guides.json (AI bölüm tanıtımı) + departments/rankings birleşimi:
"[bölüm] ne iş yapar" içeriği + o bölümü veren tüm üniversitelerin canlı
taban puanı/sıralaması. Hem retention (öğrenci İŞKUR'a gitmesin) hem SEO
içerik sayfalarının kaynağı.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from unisense.core.config import get_settings
from unisense.core.text import fold_tr
from unisense.domain.exceptions import ServiceNotReadyError


def slugify(name: str) -> str:
    """'Bilgisayar Programcılığı' → 'bilgisayar-programciligi' (URL-güvenli)."""
    s = fold_tr(name)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


@lru_cache(maxsize=1)
def _load_guides() -> dict[str, dict]:
    p = Path(get_settings().project_root) / "data" / "processed" / "dept_guides.json"
    if not p.exists():
        # lru_cache istisnayı saklamaz → dosya sonradan gelirse ilk çağrıda çalışır.
        raise ServiceNotReadyError(
            "Bölüm rehberi verisi yüklenemedi — geçici kesinti. Biraz sonra tekrar dene."
        )
    guides = json.load(open(p, encoding="utf-8"))
    return {slugify(g["name"]): g for g in guides}


def _summary(content: str, limit: int = 200) -> str:
    """İçerikten kısa özet (katalog kartı + meta description için)."""
    text = re.sub(r"[*#>_`]", "", content or "")
    text = re.sub(r"[\U0001F000-\U0001FAFF☀-➿]", "", text)  # emoji temizle
    m = re.search(r"Bölüm Nedir[:\s]*(.+)", text, re.DOTALL)
    body = m.group(1) if m else text
    body = " ".join(body.split())
    return body[:limit].rstrip() + ("…" if len(body) > limit else "")


POPULAR_VS_PAIRS: list[tuple[str, str]] = [
    ("bilgisayar-muhendisligi", "yazilim-muhendisligi"),
    ("bilgisayar-muhendisligi", "yapay-zeka-muhendisligi"),
    ("bilgisayar-muhendisligi", "endustri-muhendisligi"),
    ("yonetim-bilisim-sistemleri", "bilgisayar-muhendisligi"),
    ("yazilim-muhendisligi", "yapay-zeka-muhendisligi"),
    ("elektrik-elektronik-muhendisligi", "bilgisayar-muhendisligi"),
    ("makine-muhendisligi", "endustri-muhendisligi"),
    ("ucak-muhendisligi", "havacilik-ve-uzay-muhendisligi"),
    ("tip", "dis-hekimligi"),
    ("dis-hekimligi", "eczacilik"),
    ("hemsirelik", "ebelik"),
    ("beslenme-ve-diyetetik", "fizyoterapi-ve-rehabilitasyon"),
    ("hukuk", "psikoloji"),
    ("psikoloji", "rehberlik-ve-psikolojik-danismanlik"),
    ("isletme", "iktisat"),
    ("mimarlik", "ic-mimarlik"),
    ("okul-oncesi-ogretmenligi", "sinif-ogretmenligi"),
    ("bilgisayar-programciligi", "web-tasarimi-ve-kodlama"),
    ("ilk-ve-acil-yardim", "tibbi-goruntuleme-teknikleri"),
    ("gastronomi-ve-mutfak-sanatlari", "ascilik"),
]


def _side_metrics(g: dict) -> dict:
    """Karşılaştırma sayfası için tek bölümün özet metriklerini hesaplar."""
    progs = g.get("programs") or []
    ranks = [p["base_rank"] for p in progs if p.get("base_rank") is not None]
    scores = [p["base_score"] for p in progs if p.get("base_score") is not None]
    devlet_count = sum(1 for p in progs if str(p.get("university_type", "")).upper().startswith("DEVLET"))
    vakif_count = sum(1 for p in progs if "VAKIF" in str(p.get("university_type", "")).upper())
    score_types = sorted({p["score_type"] for p in progs if p.get("score_type")})
    total_quota = sum(int(p["quota"]) for p in progs if p.get("quota") is not None)
    return {
        "slug": g["slug"],
        "name": g["name"],
        "category": g.get("category", ""),
        "program_count": g.get("program_count") or len(progs),
        "devlet_count": devlet_count,
        "vakif_count": vakif_count,
        "score_types": score_types,
        "best_rank": min(ranks) if ranks else None,
        "lowest_rank": max(ranks) if ranks else None,
        "best_score": max(scores) if scores else None,
        "total_quota": total_quota,
        "summary": g.get("summary", ""),
        "content": g.get("content", ""),
        "top_programs": progs[:5],
    }


def _safe_http_url(url: str | None) -> str:
    s = (url or "").strip()
    return s if s.startswith(("https://", "http://")) else ""


class GuideService:
    def list_guides(self) -> list[dict]:
        guides = _load_guides()
        out = [
            {
                "slug": slug,
                "name": g["name"],
                "category": g.get("category", ""),
                "program_count": g.get("program_count", 0),
                "summary": _summary(g.get("content", "")),
            }
            for slug, g in guides.items()
        ]
        out.sort(key=lambda x: fold_tr(x["name"]))
        return out

    def get_guide(self, slug: str) -> dict | None:
        guides = _load_guides()
        g = guides.get(slug)
        if not g:
            return None
        # O bölümü veren tüm programlar + canlı taban/sıra
        from unisense.application.services.recommendation_service import _load_data

        rankings, departments, uni_lookup = _load_data()
        rank_by_code = {r["department_code"]: r for r in rankings}
        programs = []
        seen: set[str] = set()  # departments.json'da bazı kodlar tekrar ediyor — tekilleştir
        for d in departments:
            if d.get("group_name") != g["name"]:
                continue
            if d["code"] in seen:
                continue
            seen.add(d["code"])
            r = rank_by_code.get(d["code"], {})
            uni = uni_lookup.get(d["university_code"], {})
            programs.append({
                "department_code": d["code"],
                "university_name": uni.get("name", ""),
                "university_type": uni.get("type", ""),
                "city": d.get("city", ""),
                "score_type": d.get("score_type", ""),
                "base_score": r.get("base_score"),
                "base_rank": r.get("base_rank"),
                "quota": r.get("quota"),
                "scholarship": d.get("scholarship", ""),
                "education_language": d.get("education_language", ""),
            })
        # Tabanı yüksek (en zor/prestijli) önce; tabanı olmayan (boş kalan) sona
        programs.sort(key=lambda x: (x["base_score"] is None, -(x["base_score"] or 0)))
        # Veri yılı — frontend '(YYYY yerleştirme)' etiketini veriden okusun
        yillar = {r.get("year") for r in rankings[:500] if r.get("year")}
        return {
            "slug": slug,
            "data_yili": max(yillar) if yillar else None,
            "name": g["name"],
            "category": g.get("category", ""),
            "program_count": g.get("program_count", 0),
            "summary": _summary(g.get("content", "")),
            "content": g.get("content", ""),
            "programs": programs,
        }

    def list_popular_comparisons(self) -> list[dict]:
        guides = _load_guides()
        out = []
        for a, b in POPULAR_VS_PAIRS:
            ga, gb = guides.get(a), guides.get(b)
            if not ga or not gb:
                continue
            out.append({
                "vs_slug": f"{a}-vs-{b}",
                "slug_a": a,
                "name_a": ga["name"],
                "slug_b": b,
                "name_b": gb["name"],
                "category_a": ga.get("category", ""),
                "category_b": gb.get("category", ""),
            })
        return out

    def compare_guides(self, vs_slug: str) -> dict | None:
        parts = (vs_slug or "").strip().split("-vs-")
        if len(parts) != 2 or not parts[0] or not parts[1]:
            return None
        ga = self.get_guide(parts[0])
        gb = self.get_guide(parts[1])
        if not ga or not gb:
            return None
        a_metrics = _side_metrics(ga)
        b_metrics = _side_metrics(gb)
        codes_a = [p["department_code"] for p in a_metrics["top_programs"][:2] if p.get("department_code")]
        codes_b = [p["department_code"] for p in b_metrics["top_programs"][:2] if p.get("department_code")]
        sample_codes = list(dict.fromkeys(codes_a + codes_b))[:4]
        return {
            "vs_slug": f"{parts[0]}-vs-{parts[1]}",
            "data_yili": ga.get("data_yili") or gb.get("data_yili"),
            "a": a_metrics,
            "b": b_metrics,
            "sample_compare_codes": sample_codes,
        }

    def list_university_cities(self) -> dict:
        from unisense.application.services.recommendation_service import _load_data

        _, departments, uni_lookup = _load_data()
        city_map: dict[str, dict] = {}
        for u in uni_lookup.values():
            city = (u.get("city") or "").strip()
            if not city:
                continue
            s = slugify(city)
            entry = city_map.setdefault(
                s,
                {
                    "slug": s,
                    "city": city,
                    "uni_count": 0,
                    "devlet_count": 0,
                    "vakif_count": 0,
                    "program_count": 0,
                },
            )
            entry["uni_count"] += 1
            utype = str(u.get("type") or "").upper()
            if utype.startswith("DEVLET"):
                entry["devlet_count"] += 1
            elif "VAKIF" in utype:
                entry["vakif_count"] += 1

        seen_depts: set[str] = set()
        for d in departments:
            code = d.get("code")
            if not code or code in seen_depts:
                continue
            seen_depts.add(code)
            uni = uni_lookup.get(d.get("university_code", ""), {})
            city = (d.get("city") or uni.get("city") or "").strip()
            if not city:
                continue
            s = slugify(city)
            if s in city_map:
                city_map[s]["program_count"] += 1

        items = sorted(city_map.values(), key=lambda x: fold_tr(x["city"]))
        return {
            "total_cities": len(items),
            "total_unis": sum(x["uni_count"] for x in items),
            "total_devlet": sum(x["devlet_count"] for x in items),
            "total_vakif": sum(x["vakif_count"] for x in items),
            "items": items,
        }

    def get_university_city(self, city_slug: str) -> dict | None:
        from unisense.application.services.recommendation_service import _load_data

        rankings, departments, uni_lookup = _load_data()
        guides = _load_guides()
        unis_raw = [u for u in uni_lookup.values() if u.get("city") and slugify(u["city"]) == city_slug]
        if not unis_raw:
            return None

        city_name = unis_raw[0]["city"]
        unis_raw.sort(key=lambda u: (-int(u.get("department_count") or 0), fold_tr(u.get("name", ""))))
        universities = [
            {
                "code": u.get("code", ""),
                "name": u.get("name", ""),
                "type": u.get("type", ""),
                "district": u.get("district", ""),
                "founded_year": u.get("founded_year"),
                "department_count": u.get("department_count", 0),
                "accreditation": u.get("accreditation", ""),
                "website": _safe_http_url(u.get("website")),
            }
            for u in unis_raw
        ]

        rank_by_code = {r["department_code"]: r for r in rankings}
        programs = []
        seen: set[str] = set()
        for d in departments:
            code = d.get("code")
            if not code or code in seen:
                continue
            uni = uni_lookup.get(d.get("university_code", ""), {})
            c = (d.get("city") or uni.get("city") or "").strip()
            if not c or slugify(c) != city_slug:
                continue
            seen.add(code)
            r = rank_by_code.get(code, {})
            gname = d.get("group_name") or d.get("name") or ""
            gslug = slugify(gname)
            programs.append({
                "department_code": code,
                "department_name": gname or d.get("name", ""),
                "dept_slug": gslug if gslug in guides else None,
                "university_name": uni.get("name", ""),
                "university_type": uni.get("type", ""),
                "score_type": d.get("score_type", ""),
                "base_score": r.get("base_score"),
                "base_rank": r.get("base_rank"),
                "quota": r.get("quota"),
                "scholarship": d.get("scholarship", ""),
            })
        programs.sort(key=lambda x: (x["base_score"] is None, -(x["base_score"] or 0)))
        yillar = {r.get("year") for r in rankings[:500] if r.get("year")}
        devlet_count = sum(1 for u in universities if str(u.get("type", "")).upper().startswith("DEVLET"))
        vakif_count = sum(1 for u in universities if "VAKIF" in str(u.get("type", "")).upper())
        return {
            "slug": city_slug,
            "city": city_name,
            "data_yili": max(yillar) if yillar else None,
            "uni_count": len(universities),
            "devlet_count": devlet_count,
            "vakif_count": vakif_count,
            "total_programs": len(programs),
            "universities": universities,
            "top_programs": programs[:40],
        }
