"""Test ortamı: dış servislere (Sentry/GlitchTip) olay gönderilmesin ve
gerçek `backend/logs/` altına denetim dosyası yazılmasın.

`error_handler.install()` DSN doluysa `sentry_sdk.init` çağırır ve beklenmeyen
hataları gönderir. Geliştirici `.env`'inde DSN olsa bile testlerde boş olmalı.
Ortam değişkeni `.env` dosyasından önceliklidir; modül import'larından ÖNCE set edilir.
"""
import os
import tempfile

os.environ["GLITCHTIP_DSN"] = ""
os.environ["AUDIT_LOG_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="unisense-test-audit-"), "audit.log"
)
