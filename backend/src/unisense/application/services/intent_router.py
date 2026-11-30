"""Intent router — sorgu analizi, yönlendirme ve context inşa.

ask_service.py'den ayrıldı (ponytail: tek sorumluluk, küçük dosyalar).
"""
from __future__ import annotations

import re
from functools import lru_cache
from typing import TYPE_CHECKING

from unisense.core.logging import get_logger
from unisense.core.text import fold_tr
from unisense.domain.enums import ScoreType
from unisense.domain.geo import REGIONS

if TYPE_CHECKING:
    from unisense.application.services.recommendation_service import RecommendationService
    from unisense.domain.models import Query

logger = get_logger(__name__)


# === Türkçe-güvenli lowercase ===
def _tr_lower(s: str) -> str:
    return s.replace("İ", "i").replace("I", "ı").lower()


# === Pattern'ler — sorgudan sıra/puan/uni türü/bölüm çıkar ===

# Sıralama patternleri (büyükten küçüğe spesiflik)
_RANK_PATTERNS = [
    # "300.000 sıra", "1.250.000 sıralama" — noktalı sayıyı TAM yakala (1-2 grup) VE
    # "sıra" bağlamı ZORUNLU. Eski desen bağlamsızdı: "450.512 puan"ı sıra (450512)
    # sanıyor, "1.250.000"da leftmost "1.250"i alıp sırayı 1250 yapıyordu.
    (re.compile(r"\b(\d{1,3}(?:\.\d{3}){1,2})\s*\.?\s*(?:sıra|sıralam)"),
     lambda m: int(m.group(1).replace(".", ""))),
    # "300 bin", "300bin", "100K", "300 k"
    (re.compile(r"\b(\d{1,3})\s*(?:bin|k)\b"),
     lambda m: int(m.group(1)) * 1000),
    # "50000 sıra", "12000 sıralama"
    (re.compile(r"\b(\d{4,7})\s*(?:sıra|sıralam|sıramla)"),
     lambda m: int(m.group(1))),
    # "rank 50000"
    (re.compile(r"\brank[\s:]*(\d{4,7})\b"),
     lambda m: int(m.group(1))),
]

# Puan patternleri
_SCORE_PATTERNS = [
    re.compile(r"\b(\d{3}(?:[.,]\d{1,3})?)\s*puan(?:la|ı|ım)?\b"),
    re.compile(r"\bpuanım[\s:]*(\d{3}(?:[.,]\d{1,3})?)\b"),
]

# Puan türü
_SCORE_TYPE_MAP = {
    "SAY":  [r"\bsay(ı|i)sal\b", r"\bsay\b", r"\bsayisal\b"],
    "EA":   [r"e(ş|s)it\s*a(ğ|g)(ı|i)rl(ı|i)k", r"\bea\b"],
    "SÖZ":  [r"\bs(ö|o)zel\b", r"\bs(ö|o)z\b"],
    "DİL":  [r"yabanc(ı|i)\s*dil", r"\bdil\b"],
    "TYT":  [r"\btyt\b"],
}

# Üniversite türü
_UNI_TYPE_PATTERNS = [
    (re.compile(r"\bdevlet\b"),         "Devlet"),
    (re.compile(r"\bvak(ı|i)f\b"),      "Vakıf"),
    (re.compile(r"\bkktc\b"),           "KKTC"),
    (re.compile(r"\byurt\s*d(ı|i)(ş|s)(ı|i)\b"), "YURTDISI"),
]

# Trend / yıllar arası sorgu pattern'i
_TREND_PATTERNS = [
    re.compile(r"\btrend"),
    re.compile(r"\b(y(ı|i)l|y(ı|i)llar)\s+(i(ç|c)inde|aras(ı|i))"),
    re.compile(r"\bge(ç|c)mi(ş|s)"),
    re.compile(r"\b(20\d\d)\s*[-–]\s*(20\d\d)"),  # "2020-2024"
    re.compile(r"y(ü|u)kseli|d(ü|u)(ş|s)(ü|u)"),  # "yükseliş/düşüş"
    re.compile(r"\bson\s+\d+\s+y(ı|i)l"),
]

# Coğrafi filtreler — Türkçe ekler için sondan \b kaldırıldı (prefix-match)
_GEO_PATTERNS = [
    # deniz, denizi, denizin, denize, sahili, kıyısında
    (re.compile(r"\b(deniz|sahil|k(ı|i)y(ı|i))"),                       "coastal"),
    # içerideki, içerde, iç kesim, kara
    (re.compile(r"\b(i(ç|c)\s*kesim|i(ç|c)er(de|ide)|kara\s*l)"),         "inland"),
    # merkez, merkezi, merkezindeki, şehir merkezi
    (re.compile(r"\b(merkez|(ş|s)ehir\s*merkezi)"),                       "central"),
    # metropol, metropolün, büyük şehir, büyükşehir
    (re.compile(r"\b(metropol|b(ü|u)y(ü|u)k\s*(ş|s)ehir)"),               "metropolis"),
    # karadeniz, karadenize, karadeniz'in
    (re.compile(r"\bkaradeniz"),                                          "sea_karadeniz"),
    (re.compile(r"\bmarmara"),                                            "sea_marmara"),
    (re.compile(r"\bege\b"),                                              "sea_ege"),
    (re.compile(r"\bakdeniz"),                                            "sea_akdeniz"),
    (re.compile(r"\bbo(ğ|g)az\s*manzara"),                                "sea_marmara"),
]

# Şehir adından sonra gelebilecek ekler (fold'lu). Serbest önek eşleşmesi
# TUZAK: "bölüm"→"bolum" BOLU'yu, "karşı"→"karsi" KARS'ı yakalıyordu.
# Orijinaldeki iç içe grup parantezi dengesizdi — tek grup içinde hepsini topladık.
_CITY_SUFFIX = r"(?:'?(?:da|de|ta|te|dan|den|tan|ten|daki|deki|taki|teki|ya|ye|yi|yu|nin|nun|un|in|la|le|sinda|sinde))?\b"


# 81 il — sorgudan şehir tespiti için (geo.REGIONS'tan düzleştirilmiş)
@lru_cache(maxsize=1)
def _city_patterns() -> list[tuple[re.Pattern[str], str]]:
    pats = []
    for cities in REGIONS.values():
        for city in cities:
            low = fold_tr(city)
            pats.append((re.compile(rf"\b{re.escape(low)}{_CITY_SUFFIX}"), city))
    return pats


# "X bölümü NEREDE/HANGİ üniversitede var?" kalıpları
_WHERE_PATTERNS = [
    re.compile(r"hangi\s+(ü|u)niversite"),
    re.compile(r"\bnerede\b|\bnerelerde\b|\bhangi\s+(ş|s)ehir"),
    re.compile(r"\bnereler(i|e)?\b"),
    re.compile(r"\bvar\s*m(ı|i)\b"),
    re.compile(r"\bbulunan\b|\bbulunuyor\b|\ba(ç|c)an\b"),
    re.compile(r"\blistele\b|\bt(ü|u)m(ü|u)n(ü|u)\b"),
]

# Sayım/envanter soruları
_COUNT_RE = re.compile(
    r"ka(ç|c)\s*(tane|adet|program|b(ö|o)l(ü|u)m|(ü|u)niversite|kod)|"
    r"toplam\s+ka(ç|c)|say(ı|i)s(ı|i)\s+(ka(ç|c)|nedir|ne)", re.IGNORECASE)

# "24 tane tercih yap" / "tercih listesi oluştur"
_TERCIH_N_RE = re.compile(r"(\d{1,2})\s*(?:tane|adet)?\s*tercih", re.IGNORECASE)
_TERCIH_LIST_RE = re.compile(
    r"tercih\s*(listesi|yap|olu(ş|s)tur|haz(ı|i)rla|ver|et)", re.IGNORECASE)

# "kaç net yapmalıyım"
_NET_RE = re.compile(
    r"\bka(ç|c)\s*net\b|\bnet\s*(yap|gerek|laz(ı|i)m|olmal|yeter|at(ı|i)|istiyor)",
    re.IGNORECASE)

# Takip (refinement) mesajı işaretleri
_FOLLOWUP_RE = re.compile(
    r"\b(t(ü|u)m(ü|u)?|hepsi(ni)?|b(ü|u)t(ü|u)n|di(ğ|g)er(ler(i|ini)?)?|ba(ş|s)ka|"
    r"peki|bunlar(dan|ı)?|hangi(leri|si)?|ayn(ı|i)|(ş|s)ehir|il(ç|c)e|iller|"
    r"o zaman|bi(r)?\s*de|de\s*bak|da\s*bak|nas(ı|i)l)\b", re.IGNORECASE)

# Kullanıcı KENDİ puanını kastediyor mu
_SELF_SCORE_RE = re.compile(
    r"puan(ı|i)m|s(ı|i)ra(la)?m|kazan(abil|(ı|i)r\s*m)|gir(er|ebilir)\s*m|"
    r"yeter\s*m|tutar\s*m|yazabil|(ş|s)ans(ı|i)m|nereye\s*gir|benim\s*puan", re.IGNORECASE)

# OBP / diploma notu
_OBP_RE = re.compile(r"\bobp[^\d]{0,6}(\d{2,3}(?:[.,]\d+)?)", re.IGNORECASE)
_DIPLOMA_RE = re.compile(
    r"(?:diploma|ortalama|not\s*ortalam\w*)[^\d]{0,12}(\d{1,3}(?:[.,]\d+)?)", re.IGNORECASE)


@lru_cache(maxsize=1)
def _group_token_index() -> dict[str, list[str]]:
    """Bölüm grubu adlarının ayırt edici token index'i (fold'lu)."""
    from unisense.application.services.compass_taxonomy import get_taxonomy

    tok_to_groups: dict[str, set[str]] = {}
    for g in get_taxonomy()["departments"]:
        for t in re.findall(r"[a-zçğıöşü]+", fold_tr(g["name"])):
            if len(t) >= 4 and t not in {
                "bilim", "bilimleri", "yonetimi", "sanatlari", "bilgi",
                "genel", "temel", "uygulamali", "hizmetleri", "sistemleri",
                "teknolojisi", "teknolojileri", "tasarimi",
            }:
                tok_to_groups.setdefault(t, set()).add(g["name"])
    return {t: sorted(gs) for t, gs in tok_to_groups.items() if len(gs) <= 8}


# Yaygın bölüm anahtar kelimeleri
_DEPT_KEYWORDS = [
    "tıp", "diş", "eczacılık", "hemşirelik", "fizyoterapi", "veteriner",
    "bilgisayar mühendis", "yazılım mühendis", "yapay zeka", "veri bilim",
    "elektrik", "elektronik", "makine", "endüstri mühendis", "inşaat",
    "kimya mühendis", "biyomedikal", "havacılık", "uçak", "uzay", "otomotiv",
    "mimarlık", "iç mimarlık", "tasarım",
    "hukuk", "psikoloji", "sosyoloji", "felsefe",
    "iktisat", "işletme", "maliye", "muhasebe", "bankacılık", "pazarlama",
    "öğretmenlik", "eğitim",
    "matematik", "fizik", "biyoloji",
    "gazetecilik", "halkla ilişkiler", "iletişim",
    "ilahiyat",
]


def _extract_intent(query: str) -> dict | None:
    """Sorgudan sıra/puan/şehir/üni/bölüm intent'i çıkar.

    Return:
        None  → yapılandırılmış veri gerektirmeyen sorgu (saf RAG kullan)
        dict  → {rank?, score?, score_type, uni_types, departments,
                 cities, universities, geo_flags, is_count, is_net, obp_katki, list_n}
    """
    q = _tr_lower(query)

    # Sıralama
    rank = None
    for pat, fn in _RANK_PATTERNS:
        m = pat.search(q)
        if m:
            try:
                rank = fn(m)
                break
            except (ValueError, IndexError):
                pass

    # Puan
    score = None
    for pat in _SCORE_PATTERNS:
        m = pat.search(q)
        if m:
            try:
                score = float(m.group(1).replace(",", "."))
                if not (100 <= score <= 600):
                    score = None
                break
            except (ValueError, IndexError):
                pass

    # Coğrafi flagler
    geo_flags: list[str] = []
    for pat, label in _GEO_PATTERNS:
        if pat.search(q):
            geo_flags.append(label)

    # Şehir + bölüm eşleşmeleri fold'lu
    qf = fold_tr(query)

    global _CITY_PATTERNS
    if _CITY_PATTERNS is None:
        _CITY_PATTERNS = _city_patterns()
    cities: list[str] = []
    for pat, city in _CITY_PATTERNS:
        if pat.search(qf):
            cities.append(city)

    # Bölüm anahtar kelimeleri
    departments: list[str] = []
    for kw in _DEPT_KEYWORDS:
        if re.search(rf"(?<![a-z]){re.escape(fold_tr(kw))}", qf):
            departments.append(kw)

    # Taksonomi-tabanlı bölüm tespiti
    token_index = _group_token_index()
    q_words = set(re.findall(r"[a-zçğıöşü]+", qf))
    for w in q_words:
        if w in token_index and w not in [fold_tr(k) for k in departments]:
            departments.append(w)

    is_where_query = any(p.search(q) or p.search(qf) for p in _WHERE_PATTERNS)
    is_count = bool(_COUNT_RE.search(q))
    is_net = bool(_NET_RE.search(q))
    obp_katki = _parse_obp_katki(q) if is_net else None

    list_n = None
    m_n = _TERCIH_N_RE.search(q)
    if m_n:
        try:
            n = int(m_n.group(1))
            if 2 <= n <= 30:
                list_n = n
        except ValueError:
            pass
    is_tercih_list = list_n is not None or bool(_TERCIH_LIST_RE.search(q))

    # Üniversite adları
    universities: list[str] = []
    try:
        from unisense.application.services.recommendation_service import detect_universities
        universities = detect_universities(query)
    except Exception:
        pass

    has_listing_target = departments and (
        cities or universities or is_where_query or is_count or is_tercih_list or is_net)
    if rank is None and score is None and not geo_flags and not has_listing_target:
        return None

    # Puan türü
    score_type = "SAY"
    for st, pats in _SCORE_TYPE_MAP.items():
        if any(re.search(p, q) for p in pats):
            score_type = st
            break

    # Üniversite türü
    uni_types: list[str] = []
    for pat, label in _UNI_TYPE_PATTERNS:
        if pat.search(q):
            uni_types.append(label)

    return {
        "rank": rank,
        "score": score,
        "score_type": score_type,
        "uni_types": uni_types,
        "departments": departments,
        "cities": cities,
        "universities": universities,
        "geo_flags": geo_flags,
        "is_count": is_count,
        "is_net": is_net,
        "obp_katki": obp_katki,
        "list_n": list_n,
    }


_CITY_PATTERNS: list[tuple[re.Pattern[str], str]] | None = None


def _is_refinement(text: str) -> bool:
    """Kısa + takip-işareti taşıyan (kendi konusunu kurmayan) mesaj mı."""
    return len(re.findall(r"\w+", text)) <= 6 and bool(_FOLLOWUP_RE.search(text))


def _routing_text(query: Query) -> str:
    """Yapısal yönlendirme için bağlamsal metin: kısa TAKİP mesajlarında önceki
    kullanıcı mesajlarını da kat (chat bağlam sürekliliği, çok-turlu)."""
    cur = query.text
    hist = getattr(query, "history", None) or []
    if not _is_refinement(cur):
        return cur
    users = [t.text for t in hist if getattr(t, "role", None) == "user" and t.text]
    if not users:
        return cur
    collected: list[str] = []
    for txt in reversed(users[-6:]):
        collected.append(txt)
        if not _is_refinement(txt):
            break
    collected.reverse()
    return "\n".join([*collected, cur])


@lru_cache(maxsize=1)
def _rankings_year() -> int:
    """Rankings verisinin yılı — LLM'e giden 'X verisi' etiketleri veriden türesin."""
    try:
        from unisense.application.services.recommendation_service import _load_data
        rankings, _, _ = _load_data()
        years = {r.get("year") for r in rankings[:500] if r.get("year")}
        return max(years) if years else 2025
    except Exception:
        return 2025


# === YKS net tahmini (TERSİNE: taban puanı → yaklaşık net) ===
_OBP_KATKI = 50.0
_TYT_SORU = 120
_AYT_SORU = 80


def _parse_obp_katki(q: str) -> float | None:
    m = _OBP_RE.search(q)
    if m:
        obp = float(m.group(1).replace(",", "."))
        if 0 <= obp <= 500:
            return round(obp * 0.12, 1)
    m = _DIPLOMA_RE.search(q)
    if m:
        nota = float(m.group(1).replace(",", "."))
        if 0 <= nota <= 100:
            return round(nota * 5 * 0.12, 1)
    return None


def _estimate_nets(score: float | None, score_type: str, obp_katki: float | None = None) -> dict | None:
    if not score:
        return None
    katki = obp_katki if obp_katki is not None else _OBP_KATKI
    if score_type == "TYT":
        f = max(0.0, min(1.0, (score - 100 - katki) / 400))
        return {"tyt": round(f * _TYT_SORU), "ayt": None}
    f = max(0.0, min(1.0, (score - 100 - katki) / 400))
    return {"tyt": round(f * _TYT_SORU), "ayt": round(f * _AYT_SORU)}


def _detect_city_in_query(qf: str) -> str | None:
    global _CITY_PATTERNS
    if _CITY_PATTERNS is None:
        _CITY_PATTERNS = _city_patterns()
    for pat, city in _CITY_PATTERNS:
        if pat.search(qf):
            return city
    return None


def _detect_bolum_in_query(query: str) -> str:
    qf = fold_tr(query)
    best = ""
    for kw in _DEPT_KEYWORDS:
        if fold_tr(kw) in qf and len(kw) > len(best):
            best = kw
    if best:
        return best
    token_index = _group_token_index()
    words = re.findall(r"[a-zçğıöşü]+", qf)
    for w in words:
        if w in token_index:
            return w
    city = _detect_city_in_query(qf)
    city_fold = fold_tr(city) if city else ""
    for w in words:
        if len(w) >= 4 and w not in _BOLUM_STOPWORDS and w != city_fold:
            return w
    return ""


_BOLUM_STOPWORDS = frozenset({
    "kpss", "dgs", "puan", "puanla", "puani", "puanim", "puanimla",
    "kadro", "kadrosu", "kadrolar", "kadrolari", "kadroya", "kadrolara",
    "memur", "memurluk", "memuriyet", "atama", "atanabilir", "atanma",
    "hangi", "nasil", "neler", "nedir", "olabilir", "olabilirmiyim",
    "basvur", "basvuru", "basvurabilir", "basvurabilirim", "basvurabilirmiyim",
    "mezun", "mezunu", "mezunuyum", "mezunum", "bolum", "bolumu", "bolumunden",
    "gecebilir", "gecebilirmiyim", "gecis", "lisans", "onlisans", "ortaogretim",
    "program", "programlar", "programa", "tercih", "olur", "yapabilir",
    "calisabilir", "var", "yok", "gibi", "icin", "ile", "benim", "bana",
    "sonra", "once", "simdi", "yerlesebilir", "yerlesirmiyim", "istiyorum",
    "toplam", "kontenjan", "kisilik", "kisi", "kac", "adet", "acildi",
    "acilan", "acik", "kadar", "sayisi", "donem", "genel", "hepsi", "tum",
})


_KPSS_RE = re.compile(r"\bkpss\b|\bmemur(lug|luk|iyet|u|a)?\b|\batan(ma|abilir|(ı|i)r(ı|i)m)", re.IGNORECASE)
_GENERIC_PLACEMENT_RE = re.compile(
    r"nereye\s+(girebilir|yerle(ş|s))|hangi\s+(b(ö|o)l(ü|u)m|program|kadro)|"
    r"\byerle(ş|s)(ebilir|irim|me)\b|puan(ı|i)mla", re.IGNORECASE)
_DGS_RE = re.compile(
    r"\bdgs\b|dikey\s*ge(ç|c)i(ş|s)|"
    r"(ö|o)n\s*lisans.*(lisans|ge(ç|c))|lisansa\s+ge(ç|c)", re.IGNORECASE)
_KPSS_PUAN_RE = re.compile(r"\b(\d{2,3}(?:[.,]\d{1,3})?)\s*(?:kpss\s*)?puan")
_KPSS_AGG_RE = re.compile(
    r"topla(m|mda)|ka(ç|c)\s*(ki(ş|s)i|kadro|kontenjan|adet|memur)|"
    r"ka(ç|c)\s*ki(ş|s)ilik|kontenjan|ka(ç|c)\s*al(ı|i)m", re.IGNORECASE)


def _estimate_kpss_net(puan: float | None) -> int | None:
    if not puan:
        return None
    return max(0, min(120, round(2 * (puan - 40))))


def _build_kpss_context(query: str, user_context: dict | None = None) -> str:
    from unisense.core.di import get_kpss_service
    from unisense.core.text import fold_tr

    uc = user_context or {}
    qf = fold_tr(query)
    is_net = bool(_NET_RE.search(qf))
    puan = uc.get("kpss_puan")
    m = _KPSS_PUAN_RE.search(qf)
    if m:
        v = float(m.group(1).replace(",", "."))
        if 40 <= v <= 105:
            puan = v
    is_agg = bool(_KPSS_AGG_RE.search(qf))
    bolum = "" if is_agg else _detect_bolum_in_query(query)
    il = _detect_city_in_query(qf)
    duzey = ("önlisans" if "onlisans" in qf or "on lisans" in qf
             else "ortaöğretim" if "ortaogretim" in qf or "lise" in qf
             else uc.get("kpss_duzey") or "lisans")

    r = get_kpss_service().kadro_ara(bolum=bolum, puan=puan, duzey=duzey, il=il, limit=15)
    donem = r.get("donem", "2026/1")
    ozet = get_kpss_service().donem_ozeti()
    dz = ozet["duzeyler"]
    dz_str = ", ".join(f"{d} {v['kadro']} kadro/{v['kontenjan']} kişi" for d, v in dz.items())
    lines = [f"=== KPSS {donem} MERKEZİ YERLEŞTİRME (B GRUBU) KADROLARI ===",
             (f"DÖNEM GENELİ: toplam {ozet['toplam_kadro']} kadro, "
              f"{ozet['toplam_kontenjan']} kişilik kontenjan "
              f"({ozet['kurum_sayisi']} kurum, {ozet['il_sayisi']} il). "
              f"Düzey kırılımı: {dz_str}."),
             (f"Filtre: düzey={duzey}, bölüm={bolum or 'tümü'}, "
              f"il={il or 'tümü'}, puan={puan or '?'}"),
             (f"Bu filtreye uyan: {r['total']} kadro / "
              f"{r.get('toplam_kontenjan', 0)} kişilik (ilk 15 örnek)"), ""]
    if re.search(r"(ö|o)(ğ|g)retmen", qf):
        lines.insert(1, "⚠ DİKKAT: Öğretmenlik ataması sorulmuş olabilir. Öğretmen "
                        "atamaları KPSS-ÖABT ile MEB üzerinden yapılır ve AŞAĞIDAKİ "
                        "listede YER ALMAZ. Aşağıdakiler ilgili alandan mezunların "
                        "başvurabileceği B grubu memur kadrolarıdır (öğretmenlik değil).")
    if is_net:
        hedef = f" '{puan}' KPSS puanına ulaşmak için ~{_estimate_kpss_net(puan)}/120 net gerekir." if puan else ""
        lines.append(
            "YÖNERGE: Kullanıcı KAÇ NET sordu. Kadroların yanındaki '~net' TAHMİNÎ "
            "değeri kullan (KPSS puanı ≈ 40 + 0.5×net; GY+GK toplam 120 soru)." + hedef
            + " MUTLAKA belirt: tahminîdir, soru zorluğu ve aday ortalamasına göre "
            "değişir; kesin hesap için Hesap sayfası (net gir → puan gör).")
    for it in r["items"]:
        taban = f"geçen dönem taban {it['gecmis_taban']:.2f}" if it["gecmis_taban"] else "geçmiş taban yok"
        kosul = " ⚠ ÖZEL KOŞUL VAR" if it.get("ozel_kosullar") else ""
        net_s = ""
        if is_net and it.get("gecmis_taban"):
            n = _estimate_kpss_net(it["gecmis_taban"])
            if n is not None:
                net_s = f" | ~net: {n}/120"
        lines.append(f"• [{it['kadro_kodu']}] {it['unvan']} — {it['kurum']} ({it['il']}) "
                     f"kontenjan {it['kontenjan']}, {taban}, {it['eslesme']}{kosul}{net_s}")
    lines.append("")
    lines.append("NOT: B grubu merkezi yerleştirme kadroları. A grubu (uzman yrd/müfettiş) "
                 "kurum sınavlarıyla, ÖĞRETMEN atamaları ise KPSS-ÖABT ile MEB üzerinden "
                 "yapılır — ikisi de bu listede OLMAZ; kullanıcı öğretmenlik soruyorsa bunu "
                 "açıkça belirt. ⚠ işaretli kadroların yaş/YDS/sertifika gibi özel koşulları "
                 "var — kılavuzdan kontrol edilmeli. " + r["uyari"])
    return "\n".join(lines)


def _build_dgs_context(query: str, user_context: dict | None = None) -> str:
    from unisense.core.di import get_dgs_service
    from unisense.core.text import fold_tr

    uc = user_context or {}
    qf = fold_tr(query)
    puan = uc.get("dgs_puan")
    mp = re.search(r"\b(\d{3}(?:[.,]\d{1,3})?)\s*puan", qf)
    if mp:
        v = float(mp.group(1).replace(",", "."))
        if 140 <= v <= 500:
            puan = v
    pt = ("EA" if re.search(r"\bea\b|esit", qf)
          else "SÖZ" if re.search(r"\bsoz(el)?\b", qf)
          else "SAY" if re.search(r"\bsay(isal)?\b", qf)
          else uc.get("dgs_turu") or "SAY")
    bolum = _detect_bolum_in_query(query)
    il = _detect_city_in_query(qf)

    r = get_dgs_service().program_ara(puan_turu=pt, puan=puan, bolum=bolum, il=il, limit=15)
    lines = [f"=== DGS LİSANS GEÇİŞ PROGRAMLARI ({r.get('yil', _rankings_year())} tabanları) ===",
             (f"Filtre: puan türü={pt}, puan={puan or '?'}, "
              f"bölüm={bolum or 'tümü'}, il={il or 'tümü'}"),
             f"Uyan program sayısı: {r['total']} (ilk 15)", ""]
    for it in r["items"]:
        taban = f"taban {it['min_puan']:.2f}" if it["min_puan"] else "geçen yıl boş"
        lines.append(f"• [{it['department_code']}] {it['program_adi']} ({it['city']}) "
                     f"— {taban}, kontenjan {it['kontenjan']}")
    lines.append("")
    lines.append(r["uyari"])
    return "\n".join(lines)


def _build_listing_context(intent: dict, rec_service: RecommendationService) -> str:
    list_n = intent.get("list_n")
    result = rec_service.list_programs(
        cities=intent.get("cities") or None,
        uni_codes=intent.get("universities") or None,
        uni_types=intent.get("uni_types") or None,
        dept_keywords=intent.get("departments") or None,
        limit=max(30, (list_n or 0) + 6),
    )
    if not result["total"]:
        return ""

    scope = []
    if intent.get("cities"):
        scope.append("/".join(intent["cities"]))
    if intent.get("uni_types"):
        scope.append("/".join(intent["uni_types"]))
    if intent.get("universities"):
        scope.append(f"{len(intent['universities'])} üniversite")
    scope.append(", ".join(intent.get("departments") or []))

    lines = [f"=== PROGRAM LİSTESİ ({' — '.join(s for s in scope if s)}) — {_rankings_year()} verisi ==="]
    lines.append(
        f"Toplam {result['total']} program, toplam kontenjan {result['total_quota']:,}. "
        f"(İlk {len(result['programs'])} tanesi taban sırasına göre listelendi)"
    )
    if intent.get("is_count"):
        lines.append(
            f"YÖNERGE: Kullanıcı SAYIM sordu — net cevap ver: elimizde bu bölüm için "
            f"toplam {result['total']} program var. Ardından birkaç örnek göster."
        )
    us = intent.get("user_score")
    if us:
        ust = intent.get("user_score_type") or "SAY"
        usr = intent.get("user_rank")
        lines.append(
            f"KULLANICI PROFİL PUANI: {us} ({ust})"
            + (f", tahmini sıra ~{usr:,}" if usr else "")
        )
        lines.append(
            "YÖNERGE: Kullanıcı KENDİ puanıyla yerleşip yerleşemeyeceğini soruyor. "
            "Yukarıdaki her programın TABANIYLA kullanıcının puanını/sırasını kıyasla ve "
            "NET değerlendir: puan tabandan belirgin YÜKSEKSE 'rahatça yerleşirsin', "
            "YAKINSA (±birkaç puan) 'sınırda/riskli', DÜŞÜKSE 'bu puanla zor' de. "
            "Örn: '430 puanınla taban 437 olan Çukurova sınırın hafif altında — zor ama "
            "taban düşerse şansın olabilir'. TAHMİNÎdir; kesin sıra sınav sonucuna bağlı, "
            "geçen yıl tabanı bu yıl değişebilir — bunu da belirt."
        )
    if intent.get("is_net"):
        obp_k = intent.get("obp_katki")
        if obp_k is not None:
            obp_not = (
                f"Kullanıcı OBP/diploma verdi (yerleştirmeye ~{obp_k:.0f} puan katkı) — "
                f"'~net' değerleri BU DEĞERE göre hesaplandı. "
            )
        else:
            obp_not = (
                "'~net' değerleri VARSAYILAN OBP (diploma ~85 / ~50 puan katkı) ile "
                "hesaplandı; kullanıcı diploma notunu/OBP'sini yazarsa daha isabetli olur — "
                "bunu nazikçe hatırlat. "
            )
        lines.append(
            "YÖNERGE: Kullanıcı KAÇ NET gerektiğini sordu. Her programın yanındaki '~net' "
            f"TAHMİNÎ değerini kullan (TYT-AYT'de dengeli-eşit başarı varsayımıyla). {obp_not}"
            "En zor ve daha ulaşılabilir programlar için bir net ARALIĞI ver. MUTLAKA belirt: "
            "bu TAHMİNÎDİR, gerçek net dağılıma göre de değişir; kesin hesap için Hesap "
            "sayfasını (net gir → puan gör) öner."
        )
    if list_n:
        lines.append(
            f"YÖNERGE: Kullanıcı {list_n} tercihlik liste istedi ama PUAN/SIRA VERMEDİ. "
            f"Aşağıdaki verilerden {list_n} maddelik NUMARALI liste üret (taban sırasına göre, "
            f"[kod] bölüm — üniversite (şehir) sıra/taban formatında). Listenin kişiselleştirilmiş "
            f"OLMADIĞINI, puanını/sıralamasını yazarsa ya da Tercih sayfasını (/oneriler) "
            f"kullanırsa puanına göre güvenli/hedef/riskli dengesiyle kurulacağını belirt."
        )
    for p in result["programs"]:
        rank_s = f"{p['base_rank']:,}" if p["base_rank"] else "?"
        score_s = f"{p['base_score']:.2f}" if p["base_score"] else "?"
        burs = ""
        if p.get("scholarship") and p["scholarship"] not in p["department_name"]:
            burs = f" ({p['scholarship']})"
        uni = p["university_name"]
        city = "" if p["city"] and p["city"] in uni else f" ({p['city']})"
        net_s = ""
        if intent.get("is_net"):
            est = _estimate_nets(
                p["base_score"], intent.get("score_type", "SAY"),
                intent.get("obp_katki"))
            if est:
                net_s = (f" | ~net: TYT {est['tyt']}"
                         + (f"+AYT {est['ayt']}" if est["ayt"] is not None else ""))
        kars_s = ""
        us = intent.get("user_score")
        if us and p["base_score"]:
            fark = us - p["base_score"]
            if fark >= 12:
                kars_s = f" → SENİN İÇİN GÜVENLİ (puanın {us} tabandan {fark:+.0f})"
            elif fark >= -6:
                kars_s = f" → SENİN İÇİN SINIRDA/RİSKLİ (puanın {us} ≈ taban {p['base_score']:.0f})"
            else:
                kars_s = f" → SENİN İÇİN ZOR (puanın {us} tabandan {fark:.0f} geride)"
        lines.append(
            f"• [{p['department_code']}] {p['department_name']}{burs} — {uni}{city} "
            f"sıra: {rank_s} | taban: {score_s} | kontenjan: {p['quota'] or '?'}{net_s}{kars_s}"
        )
    return "\n".join(lines)


def _build_recommendation_context(intent: dict, rec_service: RecommendationService) -> str:
    if intent.get("rank") is None and intent.get("score") is None:
        listing = _build_listing_context(intent, rec_service)
        if listing:
            return listing

    try:
        st_enum = ScoreType(intent["score_type"]) if isinstance(intent["score_type"], str) else intent["score_type"]
    except ValueError:
        st_enum = ScoreType.SAY

    from unisense.domain.models import StudentProfile
    profile = StudentProfile(
        score_type=st_enum,
        score=intent.get("score"),
        rank=intent.get("rank"),
        preferred_cities=intent.get("cities") or [],
        preferred_uni_types=intent.get("uni_types") or [],
        preferred_departments=intent.get("departments") or [],
    )
    geo_flags = intent.get("geo_flags") or []
    profile._geo_flags = geo_flags
    result = rec_service.recommend(profile)

    lines = [f"=== TERCİH ÖNERİLERİ (sıra bazlı, taban verisi {_rankings_year()}) ==="]
    lines.append(f"Profil: {st_enum.value}, sıra={intent.get('rank') or '?'}, puan={intent.get('score') or '?'}")
    if intent.get("uni_types"):
        lines.append(f"Filtre: {', '.join(intent['uni_types'])}")
    if intent.get("departments"):
        lines.append(f"Bölüm: {', '.join(intent['departments'])}")
    if geo_flags:
        lines.append(f"Coğrafi filtre: {', '.join(geo_flags)}")
    lines.append(f"Notes: {result.notes}")
    list_n = intent.get("list_n")
    if list_n:
        lines.append(
            f"YÖNERGE: Kullanıcı {list_n} tercihlik liste istedi — kovalardan dengeli seç "
            f"(üstte birkaç ÜST SEVİYE, ortada HEDEF ağırlıklı, altta GÜVENLİ) ve tercih "
            f"sırasına dizilmiş NUMARALI {list_n} maddelik TEK liste üret; her maddede "
            f"[kod] bölüm — üniversite (şehir) sıra/taban yaz."
        )
    lines.append("")

    _s, _t, _r = (list_n, list_n, list_n) if list_n else (8, 10, 5)
    for cat_name, cat_list in [
        ("GÜVENLİ (rahat yerleşir)", result.safe[:_s]),
        ("HEDEF (uygun)", result.target[:_t]),
        ("ÜST SEVİYE (zorlama)", result.reach[:_r]),
    ]:
        if not cat_list:
            continue
        lines.append(f"--- {cat_name} ---")
        for r in cat_list:
            rank_s = f"{r.last_year_base_rank:,}" if r.last_year_base_rank else "?"
            score_s = f"{r.last_year_base_score:.2f}" if r.last_year_base_score else "?"
            lines.append(
                f"• [{r.department_code}] {r.department_name} — {r.university_name} ({r.city}) "
                f"sıra: {rank_s} | taban: {score_s}"
            )
        lines.append("")

    return "\n".join(lines)


_LGS_RE = re.compile(
    r"\blgs\b|(?:anadolu|fen|imam\s+hatip|sosyal\s+bilimler|meslek(?:i)?(?:\s+ve\s+teknik)?)\s+lise\w*|"
    r"\blise\s+(?:taban|yüzdelik|yuzdelik|tercih|puan)|\byüzdelik\s+dilim",
    re.IGNORECASE,
)
_TUS_DUS_RE = re.compile(
    r"\btus\b|\bdus\b|(?:uzmanlık|uzmanlik|asistanlık|asistanlik)\s+(?:taban|puan|tercih|kadro|dal)",
    re.IGNORECASE,
)
_TAKVIM_RE = re.compile(
    r"(?:sınav|sinav|başvuru|basvuru|sonuç|sonuc|tercih|geç\s+başvuru|gec\s+basvuru).{0,28}"
    r"(?:ne\s+zaman|tarih\w*|kaç\s+gün|kac\s+gun|takvim\w*|hangi\s+gün)|"
    r"(?:yks|tyt|ayt|kpss|dgs|lgs|ales|tus|dus|ags).{0,25}"
    r"(?:ne\s+zaman|kaç\s+gün|kac\s+gun|başvuru\w*\s+ne\s+zaman|takvim\w*)",
    re.IGNORECASE,
)
_KARIYER_RE = re.compile(
    r"\b(?:iş\s+ilan\w*|is\s+ilan\w*|staj\s+ilan\w*|personel\s+alım\w*|personel\s+alim\w*|"
    r"kamu\s+ilan\w*|kariyer\s+kapısı|kariyer\s+kapisi|açık\s+ilan\w*|acik\s+ilan\w*|"
    r"savunma\s+sanayi\w*\s+ilan\w*|güncel\s+ilan\w*|guncel\s+ilan\w*)\b",
    re.IGNORECASE,
)
_GUIDE_OZET_RE = re.compile(
    r"(?:formül\w*|formul\w*|konu\s+özet\w*|konu\s+ozet\w*|özet\s+kart\w*|ozet\s+kart\w*|"
    r"kural\w*\s+özet\w*|kural\w*\s+ozet\w*|"
    r"ne\s+iş\s+yapar|ne\s+is\s+yapar|mezun\w*\s+nerede\s+çalış\w*|bölüm\s+rehber\w*|bolum\s+rehber\w*|"
    r"bölüm\w*\s+nasıldır|bolum\w*\s+nasildir|\bvs\b|\bm[ıiuü]\b.{2,45}\bm[ıiuü]\b|"
    r"arasındaki\s+fark|arasindaki\s+fark|hangisini\s+seç|hangisi\s+daha\s+iyi|"
    r"(?:hangi|kaç|kac|tüm|tum|devlet|vakıf|vakif).{0,25}[üu]niversite|"
    r"[üu]niversiteler\s+(?:hangileri|neler))",
    re.IGNORECASE,
)


def _build_lgs_context(query: str, user_context: dict | None = None) -> str:
    from unisense.application.services.lgs_service import _degerlendir
    from unisense.application.services.lgs_service import _load as _load_lgs
    from unisense.core.di import get_lgs_service
    from unisense.core.text import fold_tr

    uc = user_context or {}
    qf = fold_tr(query)
    yuz = uc.get("lgs_yuzdelik")
    m = re.search(r"%\s*(\d{1,2}(?:[.,]\d{1,2})?)|(\d{1,2}(?:[.,]\d{1,2})?)\s*yuzdelik", qf)
    if m:
        v = float((m.group(1) or m.group(2)).replace(",", "."))
        if 0.01 <= v <= 100:
            yuz = v
    is_default_yuz = yuz is None
    il = _detect_city_in_query(qf)
    turler = []
    if "fen" in qf:
        turler.append("fen")
    if "imam hatip" in qf:
        turler.append("imam_hatip")
    if "anadolu" in qf and ("imam hatip" not in qf or "anadolu lise" in qf):
        turler.append("anadolu")
    if "sosyal bilimler" in qf or "sosyal lise" in qf:
        turler.append("sosyal")
    if "meslek" in qf:
        turler.append("meslek")
    pansiyon = "var" if "yatili" in qf or "pansiyon" in qf else None

    if is_default_yuz:
        # Kullanıcı yüzdelik belirtmedi ("İstanbul'daki en iyi fen liseleri hangileri?" vb.):
        # En düşük (en prestijli) yüzdelikten başlayarak gerçek okul listesini döndür + örnek 5.0 eşiği not et.
        d = _load_lgs()
        liseler = d.get("liseler", [])
        if il:
            ilf = fold_tr(il)
            liseler = [x for x in liseler if fold_tr(x.get("il", "")) == ilf]
        if turler:
            ts = set(turler)
            liseler = [x for x in liseler if x.get("tur") in ts]
        if pansiyon == "var":
            liseler = [x for x in liseler if x.get("pansiyon") and fold_tr(str(x.get("pansiyon"))) != "yok"]
        sirali = sorted(
            [x for x in liseler if x.get("yuzdelik") is not None and x.get("yuzdelik", 0) > 0],
            key=lambda x: x["yuzdelik"],
        )
        lines = [
            f"=== LGS LİSE TERCİH VERİSİ ({d.get('yil', '')}) ===",
            f"Filtre: yüzdelik=belirtilmedi (genel referans eşik / en yüksek tabanlı okullar sıralandı), il={il or 'tümü'}, tür={', '.join(turler) or 'tümü'}",
            f"Toplam eşleşen sınavlı lise: {len(sirali)}",
            "",
            "[En Yüksek Taban Yüzdelikli Liseler]",
        ]
        for s in sirali[:12]:
            ev = _degerlendir(s)
            lines.append(
                f"• {ev.get('okul')} ({ev.get('il')}/{ev.get('ilce')}) — {ev.get('tur')}, "
                f"{ev.get('dil')}, yüzdelik %{ev.get('yuzdelik')}, taban {ev.get('taban_puan')}, kontenjan {ev.get('kontenjan')}"
            )
        lines.append("NOT: Geçen yılın MEB LGS yüzdelik dilimlerine dayalı referans verisidir; kullanıcı kendi yüzdeliğini söylerse güvenli/tutar/riskli analizi yapılır.")
        return "\n".join(lines)

    res = get_lgs_service().oneri(
        yuzdelik=float(yuz),
        il=il,
        turler=turler or None,
        pansiyon=pansiyon,
        limit=6,
    )
    lines = [
        f"=== LGS LİSE TERCİH VERİSİ ({res.get('yil', '')}) ===",
        f"Filtre: yüzdelik=%{float(yuz):g}, il={il or 'tümü'}, tür={', '.join(turler) or 'tümü'}",
        f"Eşleşen okullar: güvenli {res['sayilar']['guvenli']}, tutar {res['sayilar']['tutar']}, riskli {res['sayilar']['riskli']}",
        "",
    ]
    for kova, etiket in (("guvenli", "Güvenli"), ("tutar", "Hedef/Tutar"), ("riskli", "Üst/Riskli")):
        rows = res.get(kova) or []
        if not rows:
            continue
        lines.append(f"[{etiket}]")
        for s in rows[:5]:
            lines.append(
                f"• {s.get('okul')} ({s.get('il')}/{s.get('ilce')}) — {s.get('tur')}, "
                f"{s.get('dil')}, yüzdelik %{s.get('yuzdelik')}, taban {s.get('taban_puan')}, kontenjan {s.get('kontenjan')}"
            )
    lines.append("NOT: Geçen yılın MEB LGS yüzdelik dilimlerine dayalı tahmindir.")
    return "\n".join(lines)


def _build_tus_dus_context(query: str, user_context: dict | None = None) -> str:
    from unisense.core.di import get_tus_service
    from unisense.core.text import fold_tr

    uc = user_context or {}
    qf = fold_tr(query)
    sinav = "DUS" if re.search(r"\bdus\b", qf) or uc.get("exam_track") == "DUS" else "TUS"
    svc = get_tus_service()
    puan = uc.get("dus_puan") if sinav == "DUS" else uc.get("tus_puan")
    mp = re.search(r"\b(\d{2}(?:[.,]\d{1,2})?)\s*(?:tus|dus)?\s*(?:puan\w*|ile\b)", qf) or re.search(
        r"\b(?:tus|dus)\s+(\d{2}(?:[.,]\d{1,2})?)\b", qf
    )
    if mp:
        v = float(mp.group(1).replace(",", "."))
        if 40 <= v <= 95:
            puan = v
    is_default_puan = puan is None
    if is_default_puan:
        puan = 65.0

    meta = svc.meta(sinav)
    matched_dal = None
    for dal in meta.get("dallar", []):
        df = fold_tr(dal)
        if df in qf or any(tok in qf for tok in df.split() if len(tok) >= 5):
            matched_dal = dal
            break

    res = svc.oneri(puan=float(puan), sinav=sinav, dal=matched_dal, limit=6)
    puan_label = (
        f"{float(puan):g} (kullanıcı puan belirtmediği için genel referans eşik — cevabında bunun örnek eşik olduğunu belirt)"
        if is_default_puan
        else f"{float(puan):g}"
    )
    lines = [
        f"=== {res.get('sinav', sinav)} UZMANLIK VERİSİ ({res.get('donem', '')}) ===",
        f"Filtre: puan={puan_label}, dal={matched_dal or 'tümü'}",
        f"Sayılar: güvenli {res['sayilar']['guvenli']}, tutar {res['sayilar']['tutar']}, riskli {res['sayilar']['riskli']}",
        "",
    ]
    for kova, etiket in (("guvenli", "Güvenli"), ("tutar", "Hedef/Tutar"), ("riskli", "Üst/Riskli")):
        rows = res.get(kova) or []
        if not rows:
            continue
        lines.append(f"[{etiket}]")
        for p in rows[:5]:
            lines.append(
                f"• [{p.get('kod')}] {p.get('dal')} — {p.get('kurum')} "
                f"({p.get('kontenjan_turu', 'Genel')}) taban {p.get('min_puan')}, kontenjan {p.get('kontenjan')}"
            )
    lines.append(res.get("not", ""))
    return "\n".join(lines)


def _build_takvim_context(query: str, user_context: dict | None = None) -> str:
    from unisense.core.di import get_news_service
    from unisense.core.text import fold_tr

    cal = get_news_service().takvim(limit=25, gecmis=4)
    qf = fold_tr(query)
    exam_tokens = [tok for tok in ("yks", "tyt", "ayt", "ydt", "kpss", "dgs", "lgs", "ales", "tus", "dus", "ags") if tok in qf]

    def _matches(ev: dict) -> bool:
        if not exam_tokens:
            return True
        blob = fold_tr(f"{ev.get('sinav', '')} {ev.get('tam_ad', '')}")
        return any(tok in blob for tok in exam_tokens)

    upcoming = [e for e in cal.get("yaklasan", []) if _matches(e)][:10]
    recent = [e for e in cal.get("gecmis", []) if _matches(e)][:4]
    if not upcoming and not recent:
        upcoming = cal.get("yaklasan", [])[:8]

    lines = [
        f"=== RESMİ SINAV TAKVİMİ (Güncelleme: {cal.get('guncelleme', '')}) ===",
        cal.get("not", ""),
        "",
    ]
    if upcoming:
        lines.append("Yaklaşan Etkinlikler:")
        for e in upcoming:
            kalan = "Bugün / Devam ediyor" if e.get("devam") or e.get("kalan_gun") == 0 else f"{e.get('kalan_gun')} gün kaldı"
            bitis = f" – {e.get('bitis')}" if e.get("bitis") else ""
            est = " (tahminî)" if e.get("tahmini") else ""
            lines.append(
                f"• {e.get('sinav')} ({e.get('tur')}) — {e.get('tarih')}{bitis} [{kalan}]{est}: {e.get('tam_ad')} ({e.get('aciklama')})"
            )
    if recent:
        lines.append("\nSon Geçmiş Etkinlikler:")
        for e in recent:
            lines.append(f"• {e.get('sinav')} ({e.get('tur')}) — {e.get('tarih')}: {e.get('tam_ad')}")
    lines.append("\nDetay için /takvim sayfasını ziyaret edebilirsin.")
    return "\n".join(lines)


def _detect_kariyer_bolum(qf: str) -> str | None:
    """Sorgudan kariyer_service.BOLUM_ETIKETLER anahtarlarından birini çıkarır."""
    mapping = [
        (("yapay zeka", "veri bilim", "data science"), "yapay_zeka_veri"),
        (("elektrik", "elektronik"), "elektrik_elektronik"),
        (("mekatronik", "robotik", "otomasyon"), "mekatronik"),
        (("siber guvenlik", "bilgi guvenligi", "pentest"), "siber"),
        (("devops", "sistem yonet", "bulut", "network"), "ag_sistem"),
        (("bilgisayar",), "bilgisayar"),
        (("yazilim", "software", "backend", "frontend", "fullstack"), "yazilim"),
        (("endustri",), "endustri"),
        (("makine", "imalat"), "makine"),
        (("insaat", "santiye"), "insaat"),
        (("tekniker", "teknisyen", "myo"), "tekniker"),
        (("isletme", "iktisat", "maliye", "ekonomi", "muhasebe"), "isletme"),
    ]
    for keys, tag_id in mapping:
        if any(k in qf for k in keys):
            return tag_id
    return None


def _build_kariyer_context(query: str, user_context: dict | None = None) -> str:
    from unisense.core.di import get_kariyer_service
    from unisense.core.text import fold_tr

    svc = get_kariyer_service()
    qf = fold_tr(query)
    il = _detect_city_in_query(qf)
    bolum = _detect_kariyer_bolum(qf)
    hat = "kamu" if any(w in qf for w in ("kamu", "memur", "kpss", "devlet", "resmi gazete", "kariyer kapisi")) else (
        "ozel" if any(w in qf for w in ("ozel sektor", "staj", "teknoloji", "savunma")) else None
    )
    kpss_only = True if "kpss" in qf and ("sartsiz" not in qf and "şartsız" not in query.lower()) else None

    q_kw = ""
    for kw in ("staj", "hemsire", "ogretmen", "avukat", "hukuk", "mimar", "finans", "uzman", "muhendis"):
        if kw in qf:
            # Eğer zaten spesifik mühendislik bolum etiketi seçildiyse genel 'muhendis' aramasına gerek yok
            if kw == "muhendis" and bolum:
                continue
            q_kw = kw
            break
    if not q_kw and not bolum:
        _kariyer_stops = {
            "ilan", "ilani", "ilanlar", "ilanlari", "ilanim", "personel", "alim", "alimi", "alimlari",
            "kamu", "kariyer", "kapisi", "acik", "guncel", "memur", "devlet", "ozel", "sektor", "sektoru",
            "neler", "nelerdir", "hangi", "icin", "olan", "varmi", "bulunur", "stajyer", "bolum", "mezun",
            "var", "is", "savunma", "sanayi", "sanayii", "isleri", "pozisyon", "basvuru",
        }
        il_folded = fold_tr(il) if il else ""
        for raw_tok in re.findall(r"[a-z]{4,24}", qf):
            if raw_tok in _kariyer_stops or (il_folded and raw_tok == il_folded):
                continue
            q_kw = raw_tok
            break

    res = svc.ilanlar(q=q_kw or None, il=il, bolum=bolum or None, hat=hat, kpss=kpss_only, limit=8)
    # Dar filtre 0 döndürdüyse (örn. hat='ozel' + 'muhendis' başlık uyuşmazlığı veya nadir kombinasyon) esnet
    if not res.get("toplam") and (q_kw or bolum or hat):
        res = svc.ilanlar(q=q_kw or None, il=il, bolum=bolum or None, hat=None, kpss=kpss_only, limit=8)
    if not res.get("toplam") and hat:
        res = svc.ilanlar(il=il, hat=hat, kpss=kpss_only, limit=8)

    meta = svc.meta()
    lines = [
        f"=== GÜNCEL KARİYER & PERSONEL ALIMI İLANLARI (Son tarama: {meta.get('son_tarih', '')}, Toplam havuz: {meta.get('toplam', 0)}) ===",
        f"Filtre: il={il or 'tümü'}, hat={hat or 'tümü'}, bölüm={bolum or 'tümü'}, arama={q_kw or 'tümü'} | Eşleşen: {res.get('toplam', 0)}",
        "",
    ]
    for it in (res.get("ilanlar") or [])[:8]:
        son = f", son başvuru {it.get('son_basvuru')}" if it.get("son_basvuru") else ""
        cs = f", {it.get('calisma_sekli')}" if it.get("calisma_sekli") and it.get("calisma_sekli") != "bilinmiyor" else ""
        url = f" — {it.get('url')}" if it.get("url") else ""
        lines.append(
            f"• [{it.get('kaynak', '')}] {it.get('baslik', '')} — {it.get('kurum', '')} "
            f"({it.get('il') or 'TR'}{cs}{son}){url}"
        )
    lines.append("Tüm filtreler ve güncel ilan havuzu için /kariyer sayfasına yönlendir.")
    return "\n".join(lines)


_OZET_KARTLAR_CACHE: tuple[float, list[dict]] | None = None


def _build_guide_ozet_context(query: str, user_context: dict | None = None) -> str:
    from unisense.application.services.guide_service import slugify
    from unisense.core.text import fold_tr

    qf = fold_tr(query)
    lines: list[str] = []

    if any(w in qf for w in ("formul", "ozet", "kart", "kural")):
        global _OZET_KARTLAR_CACHE
        try:
            import json
            from pathlib import Path

            from unisense.core.config import get_settings
            p = Path(get_settings().project_root) / "data" / "processed" / "ozet_kartlar.json"
            if p.exists():
                mtime = p.stat().st_mtime
                if _OZET_KARTLAR_CACHE is None or _OZET_KARTLAR_CACHE[0] != mtime:
                    with open(p, encoding="utf-8") as fh:
                        _OZET_KARTLAR_CACHE = (mtime, json.load(fh).get("kartlar", []))
            else:
                _OZET_KARTLAR_CACHE = (0.0, [])
        except Exception:
            if _OZET_KARTLAR_CACHE is None:
                _OZET_KARTLAR_CACHE = (0.0, [])
        matched_cards = []
        _card_stops = {"formul", "formulu", "formulleri", "ozet", "ozeti", "kart", "karti", "kural", "kurallari", "nedir", "neler", "verir", "misin"}
        for k in (_OZET_KARTLAR_CACHE[1] if _OZET_KARTLAR_CACHE else []):
            blob = fold_tr(f"{k.get('ders', '')} {k.get('konu', '')} {k.get('baslik', '')} {k.get('ozet', '')}")
            if any(tok in blob for tok in re.findall(r"[a-z]{4,24}", qf) if tok not in _card_stops):
                matched_cards.append(k)
        if matched_cards:
            lines.append("=== FORMÜL & KONU ÖZET KARTLARI ===")
            for k in matched_cards[:4]:
                lines.append(f"• {k.get('baslik')} ({k.get('ders')}): {k.get('ozet')} — Bağlantı: /ozet/{k.get('slug')}")

    try:
        from unisense.core.di import get_guide_service
        guide_svc = get_guide_service()
        guides = guide_svc.list_guides()

        # Tam ad eşleşmesi (uzundan kısaya maskeli arama: 'ic mimarlik' vs 'mimarlik' çakışmasını önler)
        qf_rem = qf
        exact_hits: list[tuple[int, dict]] = []
        for g in sorted(guides, key=lambda x: -len(fold_tr(x.get("name", "")))):
            gn = fold_tr(g.get("name", ""))
            if len(gn) < 3:
                continue
            m_pos = re.search(rf"\b{re.escape(gn)}\b", qf_rem)
            if m_pos:
                orig_pos = qf.find(gn)
                exact_hits.append((orig_pos if orig_pos >= 0 else m_pos.start(), g))
                qf_rem = qf_rem[:m_pos.start()] + (" " * (m_pos.end() - m_pos.start())) + qf_rem[m_pos.end():]
        exact_hits.sort(key=lambda item: item[0])
        matched_guides = [g for _, g in exact_hits]

        is_vs_query = bool(
            re.search(r"\bvs\b|\bm[iıuü]\b.{2,45}\bm[iıuü]\b|arasindaki\s+fark|hangisini\s+sec|hangisi\s+daha\s+iyi", qf)
        )
        is_guide_query = any(w in qf for w in ("ne is yapar", "mezun", "bolum rehber", "nasildir", "calisma alan"))

        if len(matched_guides) >= 2 and (is_vs_query or is_guide_query):
            ga, gb = matched_guides[0], matched_guides[1]
            cmp = guide_svc.compare_guides(f"{ga['slug']}-vs-{gb['slug']}")
            if cmp:
                ma, mb = cmp["a"], cmp["b"]
                lines.append(f"=== BÖLÜM KARŞILAŞTIRMA VERİSİ ({cmp.get('data_yili') or _rankings_year()}) ===")
                lines.append(
                    f"• {ma['name']}: {ma['program_count']} program (Devlet {ma['devlet_count']}, Vakıf {ma['vakif_count']}), "
                    f"toplam kontenjan {ma['total_quota']}, en yüksek sıra {ma['best_rank'] or '—'}, en düşük taban sıra {ma['lowest_rank'] or '—'}. Özet: {ma['summary']}"
                )
                lines.append(
                    f"• {mb['name']}: {mb['program_count']} program (Devlet {mb['devlet_count']}, Vakıf {mb['vakif_count']}), "
                    f"toplam kontenjan {mb['total_quota']}, en yüksek sıra {mb['best_rank'] or '—'}, en düşük taban sıra {mb['lowest_rank'] or '—'}. Özet: {mb['summary']}"
                )
                lines.append(f"Karşılaştırma sayfası: /bolum-karsilastir/{cmp['vs_slug']}")
        elif is_guide_query:
            if not matched_guides:
                for g in guides:
                    gn = fold_tr(g.get("name", ""))
                    if gn and any(tok in gn for tok in re.findall(r"[a-z]{5,24}", qf) if tok not in {"bolum", "bolumu", "rehber", "rehberi", "mezun", "mezunlari", "yapar", "nasildir"}):
                        matched_guides.append(g)
            if matched_guides:
                lines.append("=== BÖLÜM REHBERİ ÖZETİ ===")
                for g in matched_guides[:3]:
                    lines.append(
                        f"• {g.get('name')} ({g.get('program_count', 0)} program): {g.get('summary', '')} "
                        f"— Detay: /bolum/{g.get('slug')}"
                    )

        if "universite" in qf:
            city = _detect_city_in_query(qf)
            city_slug = slugify(city) if city else ("kibris" if ("kibris" in qf or "kktc" in qf) else None)
            if city_slug:
                cdata = guide_svc.get_university_city(city_slug)
                if cdata:
                    lines.append(
                        f"=== {cdata['city']} ÜNİVERSİTELERİ REHBERİ ({cdata.get('data_yili') or _rankings_year()}) ==="
                    )
                    lines.append(
                        f"Toplam {cdata['uni_count']} üniversite (Devlet: {cdata['devlet_count']}, Vakıf: {cdata['vakif_count']}), "
                        f"toplam {cdata['total_programs']} aktif lisans/önlisans programı."
                    )
                    for u in (cdata.get("universities") or [])[:15]:
                        lines.append(
                            f"• {u.get('name')} ({u.get('type')}, {u.get('department_count', 0)} program)"
                        )
                    lines.append(f"İl üniversite rehberi: /universiteler/{cdata['slug']}")
    except Exception:
        pass

    return "\n".join(lines)


def _build_profile_context(uc: dict | None) -> str:
    if not uc:
        return ""
    rows: list[str] = []
    yks_p = uc.get("yks_puan")
    if yks_p:
        tur = uc.get("yks_turu") or "SAY"
        sira = uc.get("yks_sira")
        if not sira:
            try:
                from unisense.application.services.recommendation_service import tahmini_sira
                est = tahmini_sira(float(yks_p), tur)
                sira = est["tahmini_sira"] if est else None
            except Exception:
                sira = None
        rows.append(f"YKS: {yks_p} puan ({tur})"
                    + (f", ~{sira:,}. başarı sırası" if sira else ""))
    elif uc.get("yks_sira"):
        tur = uc.get("yks_turu") or "SAY"
        rows.append(f"YKS: ~{int(uc['yks_sira']):,}. başarı sırası ({tur})")
    if uc.get("kpss_puan"):
        rows.append(f"KPSS: {uc['kpss_puan']} puan"
                    + (f" ({uc['kpss_duzey']})" if uc.get("kpss_duzey") else ""))
    if uc.get("dgs_puan"):
        rows.append(f"DGS: {uc['dgs_puan']} puan"
                    + (f" ({uc['dgs_turu']})" if uc.get("dgs_turu") else ""))
    if uc.get("tus_puan"):
        rows.append(f"TUS: {uc['tus_puan']} puan")
    if uc.get("dus_puan"):
        rows.append(f"DUS: {uc['dus_puan']} puan")
    if uc.get("lgs_yuzdelik") is not None:
        rows.append(f"LGS: %{uc['lgs_yuzdelik']} yüzdelik dilim")
    if uc.get("ags_net") is not None:
        rows.append(f"AGS: {uc['ags_net']} net")
    if uc.get("tercih_sehirler"):
        rows.append(f"Tercih ettiği şehirler: {', '.join(uc['tercih_sehirler'])}")
    if uc.get("tercih_uni_turu") and uc.get("tercih_uni_turu") != "all":
        rows.append(f"Üniversite tercihi: {uc['tercih_uni_turu']}")
    if uc.get("ilgi_alanlari"):
        rows.append("İlgi Pusulası alanları: " + ", ".join(str(x)[:40] for x in uc["ilgi_alanlari"][:10]))
    kalan = uc.get("calisma_kalan_konu")
    toplam = uc.get("calisma_toplam_konu")
    if kalan is not None and toplam:
        bitti = max(0, toplam - kalan)
        rows.append(f"Çalışma ilerlemesi: {toplam} konudan {bitti} işaretlendi, {kalan} konu kaldı")
    elif kalan is not None:
        rows.append(f"Çalışılacak {kalan} konu kaldı")
    if uc.get("calisma_eksik_konular"):
        rows.append("Henüz çalışılmamış öncelikli konular: " + ", ".join(str(x)[:60] for x in uc["calisma_eksik_konular"][:6]))
    zayif = uc.get("calisma_zayif")
    if zayif:
        rows.append("Zayıf/eksik konular (<%60 doğruluk): " + ", ".join(str(z)[:40] for z in zayif[:6]))
    gunluk_hedef = uc.get("gunluk_soru_hedef")
    bugun_soru = uc.get("bugun_cozulen_soru")
    if gunluk_hedef is not None:
        rows.append(f"Günlük soru hedefi: {gunluk_hedef} soru (bugün çözülen: {bugun_soru or 0})")
    elif bugun_soru:
        rows.append(f"Bugün çözülen soru sayısı: {bugun_soru}")
    if uc.get("toplam_calisma_dk") or uc.get("seri_gun"):
        rows.append(
            f"Çalışma süresi & seri: {uc.get('toplam_calisma_dk') or 0} dk toplam çalışma, "
            f"{uc.get('seri_gun') or 0} gün kesintisiz seri"
        )
    if uc.get("son_denemeler"):
        rows.append("Son deneme sonuçları: " + " | ".join(str(d)[:100] for d in uc["son_denemeler"][:4]))
    if uc.get("bekleyen_gorevler"):
        rows.append("Bekleyen plan görevleri: " + "; ".join(str(g)[:80] for g in uc["bekleyen_gorevler"][:6]))
    if uc.get("son_notlar"):
        rows.append("Aktif çalışma notları: " + " | ".join(str(n)[:80] for n in uc["son_notlar"][:4]))
    if uc.get("tercih_ozeti"):
        rows.append("Mevcut tercih listesi: " + "; ".join(str(t)[:100] for t in uc["tercih_ozeti"][:8]))
    if not rows:
        return ""
    return (
        "=== KULLANICI SINAV PROFİLİ (bu kişinin KENDİ kayıtlı verisi) ===\n"
        + "\n".join(f"- {r}" for r in rows)
        + "\nYÖNERGE: Bu, kullanıcının profilinden ve çalışma alanından SANA verilen KENDİ canlı verisidir. "
        "'puanım/sıralamam/denemelerim/görevlerim/notlarım/tercih listem' ve çalışma planı sorularında DOĞRUDAN bunları kullan. "
        "ASLA 'kişisel verine erişemem' deme — erişimin var, yukarıda listeli."
    )


# === KPSS/DGS/LGS/TUS/Takvim/Kariyer sorgu yönlendirmesi için export edilen pattern'ler ===
__all__ = [
    "DGS_RE",
    "GENERIC_PLACEMENT_RE",
    "GUIDE_OZET_RE",
    "KARIYER_RE",
    "KPSS_AGG_RE",
    "KPSS_RE",
    "LGS_RE",
    "SELF_SCORE_RE",
    "TAKVIM_RE",
    "TUS_DUS_RE",
    "build_dgs_context",
    "build_guide_ozet_context",
    "build_kariyer_context",
    "build_kpss_context",
    "build_lgs_context",
    "build_listing_context",
    "build_profile_context",
    "build_recommendation_context",
    "build_takvim_context",
    "build_tus_dus_context",
    "estimate_nets",
    "extract_intent",
    "is_refinement",
    "rankings_year",
    "routing_text",
]

# Public API (snake_case)
extract_intent = _extract_intent
routing_text = _routing_text
is_refinement = _is_refinement
build_kpss_context = _build_kpss_context
build_dgs_context = _build_dgs_context
build_lgs_context = _build_lgs_context
build_tus_dus_context = _build_tus_dus_context
build_takvim_context = _build_takvim_context
build_kariyer_context = _build_kariyer_context
build_guide_ozet_context = _build_guide_ozet_context
build_recommendation_context = _build_recommendation_context
build_listing_context = _build_listing_context
build_profile_context = _build_profile_context
estimate_nets = _estimate_nets
rankings_year = _rankings_year

# Pattern'ler (diğer modüller kullanabilir)
KPSS_RE = _KPSS_RE
DGS_RE = _DGS_RE
LGS_RE = _LGS_RE
TUS_DUS_RE = _TUS_DUS_RE
TAKVIM_RE = _TAKVIM_RE
KARIYER_RE = _KARIYER_RE
GUIDE_OZET_RE = _GUIDE_OZET_RE
GENERIC_PLACEMENT_RE = _GENERIC_PLACEMENT_RE
KPSS_AGG_RE = _KPSS_AGG_RE
SELF_SCORE_RE = _SELF_SCORE_RE