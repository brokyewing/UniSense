"""API v1 — routes."""
# NOT: `from __future__ import annotations` BİLEREK YOK. slowapi'nin
# @limiter.limit dekoratörü fonksiyonu sarmalar; string annotation'lar
# sarmalayıcının __globals__'ında çözülemez ve FastAPI body parametrelerini
# query param sanır (tüm istekler 422 döner).
import re
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi import Query as ApiQuery  # domain.models.Query ile ad çakışmasın

from unisense.api.middleware.rate_limit import (
    ASK_DAILY_GLOBAL_LIMIT,
    ASK_DAILY_LIMIT,
    ASK_LIMIT,
    DEFAULT_LIMIT,
    _global_key,
    _real_client_ip,
    limiter,
)
from unisense.api.v1.dependencies import (
    ask_service_dep,
    compare_service_dep,
    compass_service_dep,
    dgs_service_dep,
    guide_service_dep,
    kariyer_service_dep,
    kpss_service_dep,
    lgs_service_dep,
    news_service_dep,
    recommendation_service_dep,
    tus_service_dep,
)
from unisense.api.v1.schemas import (
    AskRequest,
    AskResponse,
    CoachActionSchema,
    CompareRequest,
    CompareResponse,
    CompassAxesRequest,
    CompassInterestsRequest,
    CompassInterestsTaxonomyResponse,
    CompassResponse,
    CompassSelectionRequest,
    CompassTaxonomyResponse,
    CompassTextRequest,
    DgsGecisRequest,
    DgsGecisResponse,
    DgsProgramRequest,
    DgsProgramResponse,
    DocResponse,
    ExamCalendarResponse,
    GuideDetailResponse,
    GuideListResponse,
    HealthResponse,
    HesapSilResponse,
    KariyerBolumlerResponse,
    KariyerFiltrelerResponse,
    KariyerIlanlarResponse,
    KariyerKaynaklarResponse,
    KariyerMetaResponse,
    KpssKadroRequest,
    KpssKadroResponse,
    LgsIlcelerResponse,
    LgsIllerResponse,
    LgsOneriRequest,
    LgsOneriResponse,
    ModelInfo,
    ModelsResponse,
    PreferenceResolveRequest,
    PreferenceResolveResponse,
    ProgramLookupRequest,
    ProgramLookupResponse,
    RecommendResponse,
    SiralamaResponse,
    StudentProfileRequest,
    TusMetaResponse,
    TusOneriRequest,
    TusOneriResponse,
)
from unisense.application.services import (
    AskService,
    CompareService,
    CompassService,
    RecommendationService,
    account_deletion_service,
)
from unisense.application.services.coach_action_service import detect_preference_add_intent
from unisense.application.services.employment_service import EmploymentService
from unisense.application.services.scholarship_service import ScholarshipService
from unisense.core.di import get_vector_store
from unisense.core.logging import get_logger
from unisense.domain.exceptions import DomainError, NotFoundError
from unisense.domain.models import CoachAction, Query, StudentProfile
from unisense.security.audit_log import audit, uid_hash
from unisense.security.auth import require_api_key
from unisense.security.firebase_auth import require_recent_user, require_user
from unisense.security.input_sanitizer import sanitize_history_text, sanitize_query

router = APIRouter(prefix="/api/v1", tags=["v1"])

# === Burs/Ücret Endpoints ===

@router.get("/scholarship/list")
@limiter.limit(DEFAULT_LIMIT)
def scholarship_list(
    request: Request,
    year: int | None = None,
    university: str | None = None,
    department: str | None = None,
    type_filter: str | None = None,
):
    """Burs/ücret listesini filtrele."""
    svc = ScholarshipService()
    return svc.list(year=year, university=university, department=department, type_filter=type_filter)


@router.get("/scholarship/program/{program_code}")
@limiter.limit(DEFAULT_LIMIT)
def scholarship_by_program(request: Request, program_code: str):
    """Belirli bir programın burs/ücret bilgisini döndür."""
    svc = ScholarshipService()
    result = svc.by_program(program_code)
    if result is None:
        raise HTTPException(status_code=404, detail="Burs bilgisi bulunamadı")
    return result


@router.get("/scholarship/years")
@limiter.limit(DEFAULT_LIMIT)
def scholarship_years(request: Request):
    """Mevcut veri yıllarını döndür."""
    svc = ScholarshipService()
    return {"years": svc.years()}

# === Mezun İstihdam Endpoints ===

@router.get("/employment/list")
@limiter.limit(DEFAULT_LIMIT)
def employment_list(request: Request, year: int | None = None, department: str | None = None):
    """Mezun istihdam bilgisi listesini filtrele."""
    svc = EmploymentService()
    return svc.list(year=year, department=department)


@router.get("/employment/program/{program_code}")
@limiter.limit(DEFAULT_LIMIT)
def employment_by_program(request: Request, program_code: str):
    """Belirli bir programın istihdam bilgisini döndür."""
    svc = EmploymentService()
    result = svc.by_program(program_code)
    if result is None:
        raise HTTPException(status_code=404, detail="İstihdam bilgisi bulunamadı")
    return result


@router.get("/employment/years")
@limiter.limit(DEFAULT_LIMIT)
def employment_years(request: Request):
    """Mevcut veri yıllarını döndür."""
    svc = EmploymentService()
    return {"years": svc.years()}

# === Push Notification Endpoints ===

@router.post(
    "/push/send",
    dependencies=[Depends(require_api_key), Depends(require_user)],
)
@limiter.limit(DEFAULT_LIMIT)
async def send_push(request: Request, uid: str | None = Depends(require_user)):
    """Kullanıcıya push bildirim gönder (test amaçlı)."""
    if not uid:
        raise HTTPException(status_code=400, detail="Bildirim için giriş yapmalısın")
    try:
        from unisense.application.services.push_service import (
            _get_user_tokens,
            send_push_notification,
        )
        result = send_push_notification(
            tokens=_get_user_tokens(uid),
            title="Test Bildirim",
            body="UniSense push notification testi",
        )
        return result
    except Exception as e:
        logger.error("push_send_endpoint_error", error=str(e)[:200])
        raise HTTPException(status_code=500, detail="Bildirim gönderilemedi")

@router.post(
    "/push/exam-reminder",
    dependencies=[Depends(require_api_key), Depends(require_user)],
)
@limiter.limit(DEFAULT_LIMIT)
async def exam_reminder(request: Request, uid: str | None = Depends(require_user)):
    """Sınav hatırlatma bildirimi gönder."""
    if not uid:
        raise HTTPException(status_code=400, detail="Bildirim için giriş yapmalısın")
    try:
        from unisense.application.services.push_service import send_exam_reminder
        return send_exam_reminder(uid, "YKS", 30)
    except Exception as e:
        logger.error("exam_reminder_endpoint_error", error=str(e)[:200])
        raise HTTPException(status_code=500, detail="Bildirim gönderilemedi")

@router.post(
    "/push/streak-reminder",
    dependencies=[Depends(require_api_key), Depends(require_user)],
)
@limiter.limit(DEFAULT_LIMIT)
async def streak_reminder(request: Request, uid: str | None = Depends(require_user)):
    """Seri hatırlatma bildirimi gönder."""
    if not uid:
        raise HTTPException(status_code=400, detail="Bildirim için giriş yapmalısın")
    try:
        from unisense.application.services.push_service import send_streak_reminder
        return send_streak_reminder(uid, 5)
    except Exception as e:
        logger.error("streak_reminder_endpoint_error", error=str(e)[:200])
        raise HTTPException(status_code=500, detail="Bildirim gönderilemedi")
logger = get_logger(__name__)

# LLM cevabındaki ÖSYM program kodları (9 hane) — doğrulama için
_OSYM_CODE_RE = re.compile(r"\b(\d{9})\b")


@router.get("/health", response_model=HealthResponse)
def health(response: Response) -> HealthResponse:
    """Sağlık kontrolü.

    Index boşsa 'degraded' ama 200: eskiden 503 dönüyordu ve HF kesintisinde
    (index inemeyince) Render health-check'i instance'ı öldürüp crash-loop
    yaratıyordu. RAG-dışı her şey (takvim/robotlar/öneri/hesap) chroma'sız
    çalıştığı için instance TRAFİKTE KALMALI; yalnız /ask degraded olur ve
    arka plan görevi (lifespan) index'i HF dönünce kendiliğinden indirir.
    """
    try:
        count = get_vector_store().count()
    except Exception:
        count = None
    status = "ok" if count else "degraded"
    return HealthResponse(status=status, version="0.1.0", chunks_count=count)


@router.get("/models", response_model=ModelsResponse)
def list_models() -> ModelsResponse:
    """Mevcut LLM modellerini listele — şu an sadece Gemini."""
    from unisense.core.di import get_llm_provider
    llm = get_llm_provider()
    available = bool(getattr(llm, "is_available", lambda: True)())
    models = [{
        "id": "gemini",
        "name": "Gemini",
        "available": available,
        "description": "Google Gemini Flash Lite — bulut, hızlı, geniş bilgi",
    }]
    return ModelsResponse(models=[ModelInfo(**m) for m in models])


@router.post(
    "/ask",
    response_model=AskResponse,
    dependencies=[Depends(require_api_key), Depends(require_user)],
)
# Üç katman: (1) hesap/IP başına dakika (ani patlama), (2) hesap/IP başına gün
# (tek hesabın aşırı kullanımı), (3) site geneli gün (çok-hesap LLM kota tüketme
# saldırısına sert backstop — açık Firebase kaydıyla Gemini günlük kotasını
# bitirmeyi engeller). Limit aşılınca slowapi 429 döndürür.
@limiter.limit(ASK_LIMIT)
@limiter.limit(ASK_DAILY_LIMIT)
@limiter.limit(ASK_DAILY_GLOBAL_LIMIT, key_func=_global_key)
def ask(
    request: Request,
    body: AskRequest,
) -> AskResponse:
    """Üniversite/bölüm sorgu — RAG ile."""
    # Degraded mod (index boş — ör. HF kesintisinde boot): 500 yerine anlaşılır
    # mesaj. GUARD, servis kurulumundan ÖNCE: AskService inşası embedding
    # modelini ister ve model dosyası yokken HF'e gidip ASILIR — bu yüzden
    # Depends() yerine guard sonrası elle çözülür.
    try:
        index_hazir = bool(get_vector_store().count())
    except Exception:
        index_hazir = False
    if not index_hazir:
        raise HTTPException(
            status_code=503,
            detail="Bilgi bankası şu an yükleniyor (geçici kesinti) — birkaç dakika "
                   "sonra tekrar dene. Tercih robotları ve hesaplama araçları çalışıyor.",
        )
    svc: AskService = ask_service_dep()

    safe_query = sanitize_query(body.query)

    uid = getattr(request.state, "uid", None)
    audit(
        "ask_query",
        ip=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        query=safe_query,
        extra={"uid_hash": uid_hash(uid) if uid else None},
    )

    # History'i domain'e geçir (max son 8 mesaj — daha fazlası token şişirir).
    # History de LLM'e gittiği için sanitize edilir; şüpheli turlar düşürülür.
    from unisense.domain.models import ChatTurn as DomainTurn
    history = []
    for t in (body.history or []):
        safe_text = sanitize_history_text(t.text)
        if safe_text:
            history.append(DomainTurn(role=t.role, text=safe_text))
    history = history[-8:]

    domain_query = Query(
        text=safe_query,
        top_k=body.top_k,
        history=history,
        model_preference=body.model_preference,
    )
    answer = svc.execute(
        domain_query,
        user_context=body.user_context.model_dump(exclude_none=True) if body.user_context else None,
    )

    # Program chunk'larındaki dept/uni isimlerini ve sıra/taban bilgilerini lookup ile doldur
    # — frontend'in "+ Pusulaya Ekle" / "+ Tercihe Ekle" butonları için gerekli.
    # LLM cevabındaki 9 haneli kodlar da doğrulanır: veritabanında olmayan kodlar
    # (halüsinasyon ya da RAG kaynağına sızmış injection) cevaptan temizlenir.
    from unisense.core.di import get_recommendation_service
    rec_svc = get_recommendation_service()
    pref_intent = detect_preference_add_intent(safe_query)
    doc_codes = [d.department_code for d in answer.docs if d.department_code]
    text_codes = _OSYM_CODE_RE.findall(answer.text or "")
    action_pref_codes: list[str] = []
    for act in getattr(answer, "actions", None) or []:
        if getattr(act, "type", "") == "add_preference":
            action_pref_codes.extend(str(c) for c in (act.payload or {}).get("codes", []) if c)
    history_codes: list[str] = []
    if pref_intent and body.history:
        for turn in body.history[-4:]:
            history_codes.extend(_OSYM_CODE_RE.findall(turn.text or ""))
    program_codes = list(dict.fromkeys(doc_codes + text_codes + action_pref_codes + history_codes))
    lookup_map: dict[str, dict] = {}
    lookup_ok = False
    if program_codes:
        try:
            lookups = rec_svc.lookup_programs(program_codes)
            lookup_map = {p["department_code"]: p for p in lookups if p.get("found")}
            lookup_ok = True
        except Exception as e:
            logger.warning("ask_lookup_failed", error=str(e)[:200])

    answer_text = answer.text
    if lookup_ok:
        invalid_codes = [c for c in set(text_codes) if c not in lookup_map]
        for c in invalid_codes:
            answer_text = re.sub(rf"\[{c}\]\s*|\b{c}\b", "", answer_text)
        if invalid_codes:
            logger.warning("ask_invalid_codes_stripped", codes=invalid_codes[:10])

    raw_actions = list(getattr(answer, "actions", None) or [])
    actions = [a for a in raw_actions if getattr(a, "type", "") != "add_preference"]
    pref_actions = [a for a in raw_actions if getattr(a, "type", "") == "add_preference"]
    yks_pref_codes: list[str] = []
    for pa in pref_actions:
        p = pa.payload or {}
        p_sinav = str(p.get("sinav") or "YKS").upper()
        if p_sinav != "YKS" or p.get("query"):
            actions.append(pa)
        else:
            yks_pref_codes.extend(str(c) for c in (p.get("codes") or []) if c)
    if pref_intent or yks_pref_codes:
        pref_candidates = list(dict.fromkeys(yks_pref_codes + history_codes + text_codes + doc_codes))
        valid_codes = [c for c in pref_candidates if c in lookup_map][:5]
        if valid_codes:
            actions.append(
                CoachAction(
                    type="add_preference",
                    label=f"{len(valid_codes)} programı tercih listene ekle",
                    auto_apply=True,
                    payload={"sinav": "YKS", "codes": valid_codes},
                )
            )

    docs_resp = []
    for d in answer.docs:
        info = lookup_map.get(d.department_code, {}) if d.department_code else {}
        docs_resp.append(DocResponse(
            content=d.content,
            source=d.source,
            source_url=d.source_url,
            university_code=d.university_code,
            department_code=d.department_code,
            year=d.year,
            score_type=d.score_type,
            distance=d.distance,
            department_name=info.get("department_name", ""),
            department_group_name=info.get("department_group_name", "") or info.get("department_name", ""),
            university_name=info.get("university_name", ""),
            city=info.get("city", "") or d.city,
            last_year_base_rank=info.get("last_year_base_rank"),
            last_year_base_score=info.get("last_year_base_score"),
            quota=info.get("quota"),
        ))

    return AskResponse(
        query=answer.query,
        text=answer_text,
        docs=docs_resp,
        total_latency_ms=answer.total_latency_ms,
        actions=[CoachActionSchema(**a.model_dump()) for a in actions],
    )


@router.post(
    "/recommend",
    response_model=RecommendResponse,
    dependencies=[Depends(require_api_key)],
)
@limiter.limit(DEFAULT_LIMIT)
def recommend(
    request: Request,
    body: StudentProfileRequest,
    svc: RecommendationService = Depends(recommendation_service_dep),
) -> RecommendResponse:
    """Öğrenci profiline göre tercih önerme."""
    profile = StudentProfile(**body.model_dump())
    result = svc.recommend(profile)

    def _to_item(r):
        return {
            "department_code": r.department_code,
            "university_code": r.university_code,
            "department_name": r.department_name,
            "university_name": r.university_name,
            "city": r.city,
            "fit_score": r.fit_score,
            "safety_level": r.safety_level,
            "reason": r.reason,
            "placement_probability": r.placement_probability,
            "last_year_base_rank": r.last_year_base_rank,
            "last_year_base_score": r.last_year_base_score,
            "scholarship": r.scholarship,
            "education_language": r.education_language,
            "duration_years": r.duration_years,
            "osym_conditions": r.osym_conditions,
            "trend": r.trend,
        }

    return RecommendResponse(
        safe=[_to_item(r) for r in result.safe],
        target=[_to_item(r) for r in result.target],
        reach=[_to_item(r) for r in result.reach],
        notes=result.notes,
    )


# === İlgi Pusulası ===

@router.get("/compass/taxonomy", response_model=CompassTaxonomyResponse)
def compass_taxonomy(
    svc: CompassService = Depends(compass_service_dep),
) -> CompassTaxonomyResponse:
    """Tüm bölümlerin kategoriye göre gruplu listesi (Mod A için)."""
    data = svc.get_taxonomy()
    return CompassTaxonomyResponse(**data)


@router.post("/compass/by-selection", response_model=CompassResponse)
@limiter.limit(DEFAULT_LIMIT)
def compass_by_selection(
    request: Request,
    body: CompassSelectionRequest,
    svc: CompassService = Depends(compass_service_dep),
) -> CompassResponse:
    """Mod A: seçilen bölümlere yakın diğer bölüm önerileri."""
    matches = svc.by_selection(body.selected, top_k=body.top_k)
    return CompassResponse(
        matches=matches,
        mode="selection",
        notes=f"{len(body.selected)} seçimden {len(matches)} öneri",
    )


@router.post("/compass/by-text", response_model=CompassResponse)
@limiter.limit(ASK_LIMIT)
def compass_by_text(
    request: Request,
    body: CompassTextRequest,
    svc: CompassService = Depends(compass_service_dep),
) -> CompassResponse:
    """Mod B: serbest metinden bölüm önerisi."""
    # Her istek embedding hesabı tetikler — /ask ile aynı sıkı limit
    matches = svc.by_text(body.text, top_k=body.top_k)
    return CompassResponse(matches=matches, mode="text")


@router.post("/compass/by-axes", response_model=CompassResponse)
@limiter.limit(DEFAULT_LIMIT)
def compass_by_axes(
    request: Request,
    body: CompassAxesRequest,
    svc: CompassService = Depends(compass_service_dep),
) -> CompassResponse:
    """Mod C: 5 sorulu kişilik testi → bölüm eşleştirme."""
    axes = [body.math, body.human, body.creative, body.research, body.field]
    matches = svc.by_axes(axes, top_k=body.top_k)
    return CompassResponse(matches=matches, mode="axes")


@router.get("/compass/interests", response_model=CompassInterestsTaxonomyResponse)
def compass_interests(
    svc: CompassService = Depends(compass_service_dep),
) -> CompassInterestsTaxonomyResponse:
    """Kategori başına ilgi etiketleri (pill'ler) — bölüm adı içermez."""
    return CompassInterestsTaxonomyResponse(**svc.get_interests_taxonomy())


@router.post("/compass/by-interests", response_model=CompassResponse)
@limiter.limit(DEFAULT_LIMIT)
def compass_by_interests(
    request: Request,
    body: CompassInterestsRequest,
    svc: CompassService = Depends(compass_service_dep),
) -> CompassResponse:
    """Seçilen ilgi etiketlerinden bölüm önerisi (yeni Mod A — bölüm adı yok)."""
    matches = svc.by_interests(body.interests, top_k=body.top_k)
    return CompassResponse(
        matches=matches,
        mode="interests",
        notes=f"{len(body.interests)} ilgi → {len(matches)} bölüm",
    )


@router.post("/programs/lookup", response_model=ProgramLookupResponse)
@limiter.limit(DEFAULT_LIMIT)
def programs_lookup(
    request: Request,
    body: ProgramLookupRequest,
    svc: RecommendationService = Depends(recommendation_service_dep),
) -> ProgramLookupResponse:
    """Tercih listesindeki kodlar için sıra/taban/kontenjan bilgisini batch döner."""
    programs = svc.lookup_programs(body.codes)
    return ProgramLookupResponse(programs=programs)


@router.post("/preferences/resolve", response_model=PreferenceResolveResponse)
@limiter.limit(DEFAULT_LIMIT)
def preferences_resolve(
    request: Request,
    body: PreferenceResolveRequest,
    rec_svc: RecommendationService = Depends(recommendation_service_dep),
) -> PreferenceResolveResponse:
    """Tüm sınav türleri (YKS, KPSS, DGS, TUS, DUS, LGS) için tercih öğelerini çözümle."""
    from unisense.core.text import fold_tr

    sinav = body.sinav.upper()
    code_set = {str(c).strip() for c in (body.codes or []) if str(c).strip()}
    qf = fold_tr((body.query or "").strip())
    if not code_set and len(qf) < 2:
        return PreferenceResolveResponse(sinav=sinav, items=[])
    q_tokens = [tok for tok in re.findall(r"[a-z0-9]{2,}", qf) if tok not in {"ve", "ile", "icin", "bolumu", "universitesi", "lisesi"}]
    if not q_tokens and qf:
        q_tokens = [qf]

    def _matches_tokens(blob: str) -> bool:
        return bool(q_tokens) and all(tok in blob for tok in q_tokens)

    items: list[dict] = []

    if sinav == "YKS":
        if code_set:
            items = [p for p in rec_svc.lookup_programs(list(code_set)) if p.get("found")][:5]
        elif qf:
            from unisense.application.services.recommendation_service import _load_data
            rankings, departments, uni_lookup = _load_data()
            rank_by_code = {r["department_code"]: r for r in rankings}
            scored_codes: list[tuple[float, str]] = []
            seen_codes: set[str] = set()
            for d in departments:
                dc = str(d.get("code", ""))
                if not dc or dc in seen_codes:
                    continue
                uni = uni_lookup.get(d.get("university_code", ""), {})
                blob = fold_tr(
                    f"{d.get('name', '')} {d.get('group_name', '')} "
                    f"{uni.get('name', '')} {uni.get('short_name', '')} {d.get('city', '')}"
                )
                if _matches_tokens(blob):
                    seen_codes.add(dc)
                    bs = float((rank_by_code.get(dc) or {}).get("base_score") or 0.0)
                    scored_codes.append((bs, dc))
            scored_codes.sort(key=lambda x: -x[0])
            top_codes = [dc for _, dc in scored_codes[:5]]
            items = [p for p in rec_svc.lookup_programs(top_codes) if p.get("found")][:5]
    elif sinav == "KPSS":
        from unisense.application.services.kpss_service import _load as _load_kpss
        kadrolar, _, gecmis = _load_kpss()
        gecmis_taban_map: dict[str, float] = {}
        for g in gecmis:
            gk = str(g.get("kadro_kodu", ""))
            mp = g.get("min_puan")
            if gk and mp is not None and (gk not in gecmis_taban_map or mp > gecmis_taban_map[gk]):
                gecmis_taban_map[gk] = mp
        for k in kadrolar:
            kk = str(k.get("kadro_kodu", ""))
            kurum_ad = k.get("kurum", "")
            blob = fold_tr(f"{k.get('unvan', '')} {kurum_ad} {k.get('il', '')} {k.get('ilce', '')}")
            matched = (kk in code_set) if code_set else _matches_tokens(blob)
            if matched:
                items.append({**k, "kurum": kurum_ad, "gecmis_taban": k.get("min_puan") or gecmis_taban_map.get(kk)})
                if len(items) >= 5:
                    break
        if not items and not code_set:
            for g in sorted(gecmis, key=lambda x: -(x.get("min_puan") or 0)):
                blob = fold_tr(f"{g.get('unvan', '')} {g.get('kurum', '')} {g.get('il', '')}")
                if _matches_tokens(blob):
                    items.append({**g, "gecmis_taban": g.get("min_puan")})
                    if len(items) >= 5:
                        break
    elif sinav == "DGS":
        from unisense.application.services.dgs_service import _load as _load_dgs
        dgs_matches = []
        for p in _load_dgs():
            dc = str(p.get("department_code", ""))
            blob = fold_tr(f"{p.get('program_adi', '')} {p.get('university_name', '')} {p.get('city', '')}")
            matched = (dc in code_set) if code_set else _matches_tokens(blob)
            if matched:
                dgs_matches.append(p)
        dgs_matches.sort(key=lambda x: -(x.get("min_puan") or 0))
        items = dgs_matches[:5]
    elif sinav in ("TUS", "DUS"):
        from unisense.application.services.tus_service import _load as _load_tus
        progs = (_load_tus(sinav) or {}).get("programlar", [])
        tus_matches = []
        for p in progs:
            kod = str(p.get("kod", ""))
            blob = fold_tr(f"{p.get('dal', '')} {p.get('kurum', '')} {p.get('ad', '')}")
            matched = (kod in code_set) if code_set else _matches_tokens(blob)
            if matched:
                tus_matches.append(p)
        tus_matches.sort(key=lambda x: -(x.get("min_puan") or 0))
        items = tus_matches[:5]
    elif sinav == "LGS":
        from unisense.application.services.lgs_service import _load as _load_lgs
        liseler = (_load_lgs() or {}).get("liseler", [])
        lgs_matches = []
        for lise in liseler:
            blob = fold_tr(f"{lise.get('okul', '')} {lise.get('il', '')} {lise.get('ilce', '')}")
            if _matches_tokens(blob):
                lgs_matches.append(lise)
        lgs_matches.sort(key=lambda x: (x.get("yuzdelik") is None, x.get("yuzdelik") or 999))
        items = lgs_matches[:5]

    return PreferenceResolveResponse(sinav=sinav, items=items[:5])


@router.get("/hesap/siralama", response_model=SiralamaResponse)
@limiter.limit(DEFAULT_LIMIT)
def hesap_siralama(
    request: Request,
    puan: float = ApiQuery(..., ge=0, le=600),
    tur: str = ApiQuery("SAY", max_length=6),
) -> SiralamaResponse:
    """Yerleştirme puanından TAHMİNÎ başarı sırası (program tabanlarından interpolasyon).

    Hesap makinesi puanının yanında sıra göstermek için. Gerçek ÖSYM puan-sıralama
    tablosu değil — yaklaşık; uçlarda (çok yüksek/düşük puan) daha zayıf.
    """
    from unisense.application.services.recommendation_service import tahmini_sira

    # Türkçe-güvenli normalize: 'dil'.upper() ASCII'de 'DIL' üretir ama anahtar 'DİL'
    # (ScoreType.DIL='DİL') → veri MEVCUTKEN 404 verirdi. 'i'→'İ' önce çevrilir.
    tur_norm = tur.replace("i", "İ").replace("ı", "I").upper()
    r = tahmini_sira(puan, tur_norm)
    if r is None:
        raise HTTPException(status_code=404, detail="Bu puan türü için sıralama verisi yok")
    return SiralamaResponse(**r)


# === Hesap silme (ADR-8) ===
# Kalıcı veri silme → sıkı limit: kullanıcı başına VE IP başına (saatte).
HESAP_SIL_USER_LIMIT = "5/hour"
HESAP_SIL_IP_LIMIT = "10/hour"


@router.post(
    "/hesap/sil",
    response_model=HesapSilResponse,
    dependencies=[Depends(require_api_key)],
)
@limiter.limit(HESAP_SIL_USER_LIMIT)
@limiter.limit(HESAP_SIL_IP_LIMIT, key_func=_real_client_ip)
def hesap_sil(
    request: Request,
    uid: str = Depends(require_recent_user),
) -> HesapSilResponse:
    """Hesabı kalıcı sil: users/{uid} (özyinelemeli) → siralama/{uid} → Auth kullanıcısı.

    Taze giriş (auth_time ≤ 5 dk) ZORUNLU; eski oturum → 401 `yeniden_giris_gerekli`.
    Tekrarlanabilir: zaten silinmişse yine 200. Admin yapılandırılmamış/yanlış projedeyse 503.
    İptal edilmiş token / devre dışı kullanıcı → 401 `oturum_gecersiz`. Silme sonrası doğrulama
    veri kalmışsa 502 (Auth silinmez).
    Denetim kaydı ham uid/e-posta içermez (yalnız kısa özet).
    """
    started = time.perf_counter()
    uid_ozet = account_deletion_service.uid_hash(uid)
    client_ip = _real_client_ip(request)
    sonuc = "basarili"
    posthog_sonuc: str | None = None
    try:
        posthog_sonuc = account_deletion_service.delete_account(uid, request.state.id_token)
    except DomainError as e:
        sonuc = getattr(e, "audit_sonuc", e.code)
        raise
    except Exception:
        sonuc = "internal_error"
        raise
    finally:
        audit(
            "hesap_sil",
            ip=client_ip,
            extra={
                "uid_hash": uid_ozet,
                "sonuc": sonuc,
                "posthog": posthog_sonuc,
                "sure_ms": int((time.perf_counter() - started) * 1000),
            },
        )
    return HesapSilResponse(silindi=True)


_konular_cache: dict | None = None


def _load_konular() -> dict:
    """Konu takip verisi (data/processed/konular.json) — bir kez yüklenip cache'lenir."""
    global _konular_cache
    if _konular_cache is None:
        import json
        from pathlib import Path

        from unisense.core.config import get_settings
        p = Path(get_settings().project_root) / "data" / "processed" / "konular.json"
        _konular_cache = json.load(open(p, encoding="utf-8"))
    return _konular_cache


@router.get("/konular")
@limiter.limit(DEFAULT_LIMIT)
def konular(request: Request, sinav: str | None = ApiQuery(None, max_length=8)) -> dict:
    """Konu takip listesi — tüm sınavlar veya ?sinav=YKS/KPSS/DGS/LGS ile tek sınav."""
    data = _load_konular()
    if sinav:
        s = data["sinavlar"].get(sinav.upper())
        if not s:
            raise HTTPException(status_code=404, detail="Bu sınav için konu verisi yok")
        return {"surum": data["surum"], "sinav": sinav.upper(), **s}
    return data


_ozet_cache: dict | None = None


def _load_ozet_kartlar() -> dict:
    """Formül/özet kartları (data/processed/ozet_kartlar.json) — bir kez cache'lenir."""
    global _ozet_cache
    if _ozet_cache is None:
        import json
        from pathlib import Path

        from unisense.core.config import get_settings
        p = Path(get_settings().project_root) / "data" / "processed" / "ozet_kartlar.json"
        _ozet_cache = json.load(open(p, encoding="utf-8"))
    return _ozet_cache


@router.get("/ozet-kartlar")
@limiter.limit(DEFAULT_LIMIT)
def ozet_kartlar(request: Request, ders: str | None = ApiQuery(None, max_length=30)) -> dict:
    """Formül/özet kartları — tümü veya ?ders=Matematik/Geometri/Fizik/Kimya ile filtreli."""
    data = _load_ozet_kartlar()
    if ders:
        d = ders.strip().lower()
        kartlar = [k for k in data["kartlar"] if k.get("ders", "").lower() == d]
        if not kartlar:
            raise HTTPException(status_code=404, detail="Bu ders için özet kartı yok")
        return {"surum": data["surum"], "not": data.get("not", ""), "kartlar": kartlar}
    return data


@router.post("/kpss/kadrolar", response_model=KpssKadroResponse)
@limiter.limit(DEFAULT_LIMIT)
def kpss_kadrolar(
    request: Request,
    body: KpssKadroRequest,
    svc=Depends(kpss_service_dep),
) -> KpssKadroResponse:
    """Aktif KPSS tercih dönemi kadroları — bölüm/puan/il filtresiyle.

    'Bilgisayar mühendisi hangi kadrolara başvurabilir?' → nitelik kodu
    eşleşmesi + geçmiş dönem taban puanı karşılaştırması.
    """
    result = svc.kadro_ara(
        bolum=body.bolum,
        puan=body.puan,
        duzey=body.duzey,
        il=body.il,
        iller=body.iller,
        limit=body.limit,
    )
    return KpssKadroResponse(**result)


@router.post("/dgs/gecis", response_model=DgsGecisResponse)
@limiter.limit(DEFAULT_LIMIT)
def dgs_gecis(
    request: Request,
    body: DgsGecisRequest,
    svc=Depends(dgs_service_dep),
) -> DgsGecisResponse:
    """Önlisans bölümü → geçilebilecek lisans bölümleri (ÖSYM DGS Tablo-2)."""
    return DgsGecisResponse(**svc.gecis_ara(body.onlisans))


@router.post("/dgs/programlar", response_model=DgsProgramResponse)
@limiter.limit(DEFAULT_LIMIT)
def dgs_programlar(
    request: Request,
    body: DgsProgramRequest,
    svc=Depends(dgs_service_dep),
) -> DgsProgramResponse:
    """DGS puanıyla geçilebilecek lisans programları (ÖSYM yıllık min/max)."""
    result = svc.program_ara(
        puan_turu=body.puan_turu,
        puan=body.puan,
        bolum=body.bolum,
        il=body.il,
        uni_turu=body.uni_turu,
        oneri=body.oneri,
        limit=body.limit,
    )
    return DgsProgramResponse(**result)


# === Bölüm Rehberi (gezilebilir /bolum) ===

@router.get("/bolumler", response_model=GuideListResponse)
@limiter.limit(DEFAULT_LIMIT)
def bolum_katalog(
    request: Request,
    svc=Depends(guide_service_dep),
) -> GuideListResponse:
    """Bölüm rehberi kataloğu — tanıtımı olan tüm bölümler (SEO + gezinme)."""
    items = svc.list_guides()
    return GuideListResponse(total=len(items), items=items)


@router.get("/bolum/{slug}", response_model=GuideDetailResponse)
@limiter.limit(DEFAULT_LIMIT)
def bolum_detay(
    request: Request,
    slug: str,
    svc=Depends(guide_service_dep),
) -> GuideDetailResponse:
    """Tek bölüm: tanıtım içeriği + o bölümü veren tüm üniversitelerin canlı tabanı."""
    detail = svc.get_guide(slug)
    if detail is None:
        raise NotFoundError("Bölüm rehberi bulunamadı")
    return GuideDetailResponse(**detail)


@router.get("/universiteler")
@limiter.limit(DEFAULT_LIMIT)
def universiteler_sehirler(
    request: Request,
    svc=Depends(guide_service_dep),
) -> dict:
    """81 il + KKTC üniversite kataloğu özeti."""
    return svc.list_university_cities()


@router.get("/universiteler/{il_slug}")
@limiter.limit(DEFAULT_LIMIT)
def universiteler_il_detay(
    request: Request,
    il_slug: str,
    svc=Depends(guide_service_dep),
) -> dict:
    """Tek ildeki üniversiteler ve en yüksek taban puanlı 40 bölüm."""
    detail = svc.get_university_city(il_slug)
    if detail is None:
        raise NotFoundError("Şehir bulunamadı")
    return detail


@router.get("/bolum-karsilastir")
@limiter.limit(DEFAULT_LIMIT)
def bolum_karsilastir_liste(
    request: Request,
    svc=Depends(guide_service_dep),
) -> dict:
    """Küratörlü 20 popüler ikili bölüm karşılaştırma listesi."""
    return {"items": svc.list_popular_comparisons()}


@router.get("/bolum-karsilastir/{vs_slug}")
@limiter.limit(DEFAULT_LIMIT)
def bolum_karsilastir_detay(
    request: Request,
    vs_slug: str,
    svc=Depends(guide_service_dep),
) -> dict:
    """İki bölümün yan yana taban sıra/puan, kontenjan ve tanıtım karşılaştırması."""
    detail = svc.compare_guides(vs_slug)
    if detail is None:
        raise NotFoundError("Karşılaştırılacak bölüm çifti bulunamadı")
    return detail


@router.get("/takvim", response_model=ExamCalendarResponse)
@limiter.limit(DEFAULT_LIMIT)
def sinav_takvimi(
    request: Request,
    svc=Depends(news_service_dep),
) -> ExamCalendarResponse:
    """Yaklaşan sınav etkinlikleri (kalan gün hesaplı) — haber akışı/takvim."""
    return ExamCalendarResponse(**svc.takvim())


@router.get("/lgs/iller", response_model=LgsIllerResponse)
@limiter.limit(DEFAULT_LIMIT)
def lgs_iller(
    request: Request,
    svc=Depends(lgs_service_dep),
) -> LgsIllerResponse:
    """LGS lise verisinde bulunan iller (öneri filtresi dropdown'ı için)."""
    return LgsIllerResponse(iller=svc.iller())


@router.get("/lgs/ilceler", response_model=LgsIlcelerResponse)
@limiter.limit(DEFAULT_LIMIT)
def lgs_ilceler(
    request: Request,
    il: str,
    svc=Depends(lgs_service_dep),
) -> LgsIlcelerResponse:
    """Seçilen ildeki ilçeler (öneri filtresi dropdown'ı için)."""
    return LgsIlcelerResponse(ilceler=svc.ilceler(il))


@router.get("/lgs/sehirler")
@limiter.limit(DEFAULT_LIMIT)
def lgs_sehirler(
    request: Request,
    svc=Depends(lgs_service_dep),
) -> dict:
    """81 il LGS lise özet dizini (SEO gezinme için)."""
    return {"items": svc.il_listesi()}


@router.get("/lgs/il/{il_slug}")
@limiter.limit(DEFAULT_LIMIT)
def lgs_il_detay(
    request: Request,
    il_slug: str,
    svc=Depends(lgs_service_dep),
) -> dict:
    """Tek ilin tüm LGS sınavlı liseleri ve yüzdelik tabanları."""
    detail = svc.il_detay(il_slug)
    if detail is None:
        raise NotFoundError("İl bulunamadı")
    return detail


@router.post("/lgs/oneri", response_model=LgsOneriResponse)
@limiter.limit(DEFAULT_LIMIT)
def lgs_oneri(
    request: Request,
    payload: LgsOneriRequest,
    svc=Depends(lgs_service_dep),
) -> LgsOneriResponse:
    """Yüzdelik dilim (+ il/ilçe/tür) → güvenli/tutar/riskli lise önerileri (tersine).

    TAHMİNÎDİR: geçen yılın taban yüzdeliklerine dayanır (veri yılı yanıttaki
    `yil` alanındadır).
    """
    result = svc.oneri(
        yuzdelik=payload.yuzdelik,
        il=payload.il,
        iller=payload.iller,
        ilce=payload.ilce,
        turler=payload.turler,
        pansiyon=payload.pansiyon,
    )
    return LgsOneriResponse(**result)


def _norm_sinav(s: str | None) -> str:
    val = (s if s is not None else "TUS").strip().upper()
    if not val:
        return "TUS"
    if val not in ("TUS", "DUS"):
        raise HTTPException(status_code=400, detail="sinav 'TUS' veya 'DUS' olmalıdır")
    return val


@router.get("/tus/meta", response_model=TusMetaResponse)
@limiter.limit(DEFAULT_LIMIT)
def tus_meta(
    request: Request,
    sinav: str = "TUS",
    svc=Depends(tus_service_dep),
) -> TusMetaResponse:
    """TUS/DUS meta: dönem + dal listesi (öneri filtresi dropdown'ı için)."""
    return TusMetaResponse(**svc.meta(_norm_sinav(sinav)))


@router.post("/tus/oneri", response_model=TusOneriResponse)
@limiter.limit(DEFAULT_LIMIT)
def tus_oneri(
    request: Request,
    payload: TusOneriRequest,
    svc=Depends(tus_service_dep),
) -> TusOneriResponse:
    """K/T puanı (+ dal/kurum/tür) → yerleşebileceğin uzmanlık programları.

    TAHMÎNİDİR: geçen dönem ÖSYM en küçük yerleşme puanlarına dayanır.
    """
    result = svc.oneri(
        puan=payload.puan,
        sinav=_norm_sinav(payload.sinav),
        dal=payload.dal,
        kontenjan_turu=payload.kontenjan_turu,
        kurum=payload.kurum,
    )
    return TusOneriResponse(**result)


@router.post("/programs/compare", response_model=CompareResponse)
@limiter.limit(DEFAULT_LIMIT)
def programs_compare(
    request: Request,
    body: CompareRequest,
    svc: CompareService = Depends(compare_service_dep),
) -> CompareResponse:
    """2-5 ÖSYM kodunu yan yana karşılaştır (trend, taban, sıra, kontenjan, kadro)."""
    result = svc.compare(body.codes)
    return CompareResponse(**result)


@router.get("/kariyer/ilanlar", response_model=KariyerIlanlarResponse)
@limiter.limit(DEFAULT_LIMIT)
def kariyer_ilanlar(
    request: Request,
    hat: str | None = None,
    q: str | None = ApiQuery(None, max_length=120),
    kaynak: str | None = ApiQuery(None, max_length=80),
    sehir: str | None = ApiQuery(None, max_length=40),
    bolum: str | None = ApiQuery(None, max_length=40),
    il: str | None = ApiQuery(None, max_length=40),
    bolge: str | None = ApiQuery(None, max_length=30),
    ilce: str | None = ApiQuery(None, max_length=60),
    calisma_sekli: list[str] | None = ApiQuery(None),
    istihdam_turu: list[str] | None = ApiQuery(None),
    deneyim: list[str] | None = ApiQuery(None),
    kpss: bool | None = None,
    sadece_yeni: bool = False,
    limit: int = ApiQuery(20, ge=1, le=100),
    sayfa: int = ApiQuery(1, ge=1),
    boyut: int = ApiQuery(20, ge=1, le=100),
    sira: str = ApiQuery("tarih_desc", max_length=20),
    svc=Depends(kariyer_service_dep),
) -> KariyerIlanlarResponse:
    """Günlük kariyer sinyalleri (tarihe göre tersten; `yeni` = son 7 günde görülen).

    `toplam` sayfalama öncesi kayıt sayısıdır. Eski `limit` korunur:
    yalnız `limit` verilirse sayfa boyu olur. `sira`: tarih_desc | son_basvuru_asc.
    """
    if sira not in ("tarih_desc", "son_basvuru_asc"):
        sira = "tarih_desc"
    result = svc.ilanlar(
        hat=hat, q=q, kaynak=kaynak, sehir=sehir, bolum=bolum,
        il=il, bolge=bolge, ilce=ilce, calisma_sekli=calisma_sekli,
        istihdam_turu=istihdam_turu, deneyim=deneyim, kpss=kpss,
        sadece_yeni=sadece_yeni, limit=limit, sayfa=sayfa, boyut=boyut,
        sira=sira,
    )
    return KariyerIlanlarResponse(**result)


@router.get("/kariyer/kaynaklar", response_model=KariyerKaynaklarResponse)
@limiter.limit(DEFAULT_LIMIT)
def kariyer_kaynaklar(
    request: Request,
    hat: str | None = None,
    svc=Depends(kariyer_service_dep),
) -> KariyerKaynaklarResponse:
    """Kariyer kaynak rehberi: Hat A (kamu) + Hat B (özel) dış bağlantıları."""
    result = svc.kaynaklar(hat=hat)
    return KariyerKaynaklarResponse(**result)


@router.get("/kariyer/meta", response_model=KariyerMetaResponse)
@limiter.limit(DEFAULT_LIMIT)
def kariyer_meta(
    request: Request,
    svc=Depends(kariyer_service_dep),
) -> KariyerMetaResponse:
    """Kariyer veri durumu: kayıt sayısı + en güncel tarih."""
    return KariyerMetaResponse(**svc.meta())


@router.get("/kariyer/bolumler", response_model=KariyerBolumlerResponse)
@limiter.limit(DEFAULT_LIMIT)
def kariyer_bolumler(
    request: Request,
    svc=Depends(kariyer_service_dep),
) -> KariyerBolumlerResponse:
    """Bölüm seçici rehberi: etiket + o bölümdeki kayıt sayısı."""
    return KariyerBolumlerResponse(**svc.bolumler())


@router.get("/kariyer/filtreler", response_model=KariyerFiltrelerResponse)
@limiter.limit(DEFAULT_LIMIT)
def kariyer_filtreler(
    request: Request,
    svc=Depends(kariyer_service_dep),
) -> KariyerFiltrelerResponse:
    """Facet: filtre panelini besleyen mevcut değerler + sayıları."""
    return KariyerFiltrelerResponse(**svc.filtreler())
