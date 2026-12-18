"""UniSense application config."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # === Uygulama ===
    app_env: str = Field(default="development", pattern="^(development|staging|production)$")
    app_host: str = "0.0.0.0"
    app_port: int = 8002
    app_log_level: str = Field(default="INFO", pattern="^(DEBUG|INFO|WARNING|ERROR|CRITICAL)$")
    glitchtip_dsn: str = ""

    # === LLM ===
    gemini_api_keys: str = ""
    gemini_api_key: str = ""
    # Default: Flash Lite ailesi (yüksek free tier — 500 RPD / 250K TPM / 15 RPM)
    # .env içinde GEMINI_MODEL_QUALITY ile override edilebilir
    gemini_model_fast: str = "gemini-2.5-flash-lite"
    gemini_model_quality: str = "gemini-2.5-flash"
    # Quota dolunca otomatik fallback için fallback model (opsiyonel)
    gemini_model_fallback: str = "gemini-2.5-flash-lite"

    # === ChromaDB / Embeddings ===
    chroma_persist_dir: str = "./data/embeddings/chromadb"
    chroma_collection: str = "unisense"
    # Sağlayıcı seçimi:
    #   local  → statik Model2Vec tablosu (int8 ~130MB RAM, $0, kota yok,
    #            <1ms/sorgu) — varsayılan. Not: transformer'lı MiniLM ONNX
    #            denendi, yüklenince ~415MB RAM istiyor → 512MB'a sığmadı.
    #   gemini → Gemini API (daha kaliteli ama index kurulumu billing ister:
    #            free tier günlük istek limiti 24k chunk'a yetmez)
    # DİKKAT: Index hangi sağlayıcıyla üretildiyse sorgular da onunla yapılmalı.
    embedding_provider: str = Field(default="local", pattern="^(local|gemini)$")
    gemini_embedding_model: str = "models/gemini-embedding-001"
    embedding_dim: int = 768         # sadece gemini için
    static_embedding_dim: int = 384  # damıtılmış tablo (MiniLM taban boyutu)

    @property
    def effective_embedding_dim(self) -> int:
        return self.static_embedding_dim if self.embedding_provider == "local" else self.embedding_dim

    # === Güvenlik ===
    security_require_api_key: bool = False
    security_api_keys: str = ""
    # Firebase ID token doğrulaması — production'da true olmalı.
    # SPA'ya gizli API key gömülemez; kullanıcı kimliği Firebase Auth ile doğrulanır.
    security_require_auth: bool = False
    firebase_project_id: str = ""
    rate_limit_ask: int = 20               # /ask — hesap/IP başına dakika
    rate_limit_default: int = 60           # diğer uçlar — dakika
    # /ask GÜNLÜK tavanları — LLM kota tükenme saldırısına karşı (açık Firebase
    # kaydıyla çok hesap açıp günün Gemini kotasını bitirmeyi engeller):
    #  - hesap başı günlük: tek hesabın aşırı çağrısını ucuza durdurur
    #  - GLOBAL günlük: tüm hesaplar toplamına sert backstop (çok-hesap saldırısı)
    # Değerler env ile ayarlanabilir; Gemini ücretsiz kotasının altında tutulmalı.
    rate_limit_ask_daily: int = 60         # hesap/IP başına gün
    rate_limit_ask_daily_global: int = 1200  # tüm site toplamı / gün
    cors_allowed_origins: str = (
        "https://www.unisense.com.tr,https://unisense.com.tr,"
        "http://localhost:5173,http://localhost:5174,"
        "http://127.0.0.1:5173,http://127.0.0.1:5174"
    )
    audit_log_path: str = "./logs/audit.log"
    # Denetim kaydı özetleri (uid_hash / query_hash) için HMAC-SHA256 anahtarı.
    # Boşsa süreç başına rastgele 32 bayt üretilir (süreç yeniden başlayınca özetler değişir).
    audit_hash_secret: str = ""

    # === PostHog (hesap silme) ===
    # project_id + personal_api_key (person:write) birlikte doluysa hesap silmede
    # PostHog kişi kaydı silinir; eksikse adım atlanır. Host management API host'udur.
    posthog_api_host: str = "https://eu.posthog.com"
    posthog_project_id: str = ""
    posthog_personal_api_key: str = ""

    # === Dış kaynaklar ===
    yok_atlas_base: str = "https://yokatlas.yok.gov.tr"
    osym_base: str = "https://www.osym.gov.tr"
    urap_base: str = "https://www.urapcenter.org"

    @field_validator("gemini_api_keys")
    @classmethod
    def _validate_keys(cls, v: str) -> str:
        # İki geçerli format var:
        #   AIza... → eski Standard key (Google Eylül 2026'da tamamen kapatıyor!)
        #   AQ.  ... → yeni Auth key (Haziran 2026'dan beri varsayılan)
        # DAYANIKLILIK: bozuk formatlı key'i FIRLATMA — DÜŞÜR. Aksi halde tek
        # hatalı key (ör. GitHub secret'ine yanlış yapıştırılan bir değer) tüm
        # Settings()'i, dolayısıyla backend boot'unu VE her workflow'u çökertir.
        # Bozuklar atılır, geçerliler kalır; hiç geçerli yoksa boş döner (uygulama
        # RAG-dışı çalışır, generate script "key yok" ile temiz çıkar).
        if not v.strip():
            return v
        keys = [k.strip() for k in v.split(",") if k.strip()]
        valid = [k for k in keys if k.startswith(("AIza", "AQ."))]
        dropped = len(keys) - len(valid)
        if dropped:
            import sys as _sys
            # Key İÇERİĞİNİ yazma (loga sızmasın) — sadece sayı
            print(f"[config] UYARI: {dropped} Gemini key'i geçersiz formatta "
                  f"(AIza/AQ. ile başlamıyor) — atlandı. Geçerli kalan: {len(valid)}.",
                  file=_sys.stderr)
        return ",".join(valid)

    @property
    def gemini_keys_list(self) -> list[str]:
        if self.gemini_api_keys:
            return [k.strip() for k in self.gemini_api_keys.split(",") if k.strip()]
        if self.gemini_api_key:
            return [self.gemini_api_key]
        return []

    @property
    def api_keys_set(self) -> set[str]:
        return {k.strip() for k in self.security_api_keys.split(",") if k.strip()}

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_allowed_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def project_root(self) -> Path:
        return Path(__file__).resolve().parents[3]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    s = Settings()  # type: ignore[call-arg]
    # Production'da auth kapalıysa yüksek sesle uyar (env unutulur/typo olursa /ask
    # sessizce auth'suz açılırdı). RAISE ETME — validator'da hata Settings'i çökertir.
    if s.is_production and not s.security_require_auth:
        import logging
        logging.getLogger("unisense").error(
            "GÜVENLİK: app_env=production ama SECURITY_REQUIRE_AUTH kapalı — "
            "kimlik doğrulama zorlanmıyor! Ortam değişkenini kontrol et."
        )
    return s
