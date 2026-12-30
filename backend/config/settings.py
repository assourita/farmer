"""Django settings for FARM MANAGER."""

from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv
import os

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent

load_dotenv(ROOT_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


DEBUG = env_bool("DJANGO_DEBUG", True)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY est obligatoire en production.")
    SECRET_KEY = "dev-only-insecure-secret-key"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]
# Dev mobile (Expo Go via IP LAN) : accepter tout host si DEBUG.
if DEBUG and "*" not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append("*")
# Render / reverse proxies
if ".onrender.com" not in ALLOWED_HOSTS and not DEBUG:
    ALLOWED_HOSTS.append(".onrender.com")


# Accès réservé : seul l'administrateur de la plateforme ouvre une ferme.
PUBLIC_SIGNUP = os.getenv("PUBLIC_SIGNUP", "False").lower() in ("1", "true", "yes")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "corsheaders",
    "django_filters",
    "rest_framework",
    "rest_framework_simplejwt",
    "drf_spectacular",
    # Local apps
    "apps.accounts",
    "apps.permissions",
    "apps.farms",
    "apps.subscriptions",
    "apps.species",
    "apps.livestock",
    "apps.batches",
    "apps.eggs",
    "apps.milk",
    "apps.movements",
    "apps.health",
    "apps.facilities",
    "apps.inventory",
    "apps.employees",
    "apps.tasks",
    "apps.partners",
    "apps.catalog",
    "apps.purchasing",
    "apps.sales",
    "apps.deliveries",
    "apps.missions",
    "apps.journal",
    "apps.spending",
    "apps.invoicing",
    "apps.treasury",
    "apps.payments",
    "apps.synchronization",
    "apps.audit",
    "apps.reports",
    "apps.traceability",
    "apps.support",
    "apps.notifications",
    "apps.breeding",
    "apps.marketplace",
    "apps.assist",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.farms.middleware.ActiveFarmMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

USE_SQLITE = env_bool("USE_SQLITE", False)
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()


def _render_public_database_url(url: str) -> str:
    """Internal Render hosts (dpg-xxx-a) only resolve in the same region.

    farmer-api was created in Frankfurt and farmer-db in Oregon; the private
    hostname cannot be used across regions, so rewrite to the public host.
    """
    from urllib.parse import urlparse, urlunparse

    parsed = urlparse(url)
    host = parsed.hostname or ""
    if not (host.startswith("dpg-") and "." not in host):
        return url
    region = os.getenv("RENDER_POSTGRES_REGION", "oregon").strip() or "oregon"
    public_host = f"{host}.{region}-postgres.render.com"
    creds, _, hostport = parsed.netloc.rpartition("@")
    new_hostport = hostport.replace(host, public_host, 1)
    netloc = f"{creds}@{new_hostport}" if creds else new_hostport
    return urlunparse(parsed._replace(netloc=netloc))


if DATABASE_URL:
    DATABASE_URL = _render_public_database_url(DATABASE_URL)
    # dj_database_url.config() relit os.environ et ignorerait le rewrite
    os.environ["DATABASE_URL"] = DATABASE_URL

if USE_SQLITE:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.environ.get("SQLITE_PATH") or BASE_DIR / "db.sqlite3",
            # Deux écritures simultanées s'attendent au lieu d'échouer (« database is locked »).
            "OPTIONS": {
                "timeout": 20,
                "transaction_mode": "IMMEDIATE",
                "init_command": "PRAGMA journal_mode=WAL;",
            },
        }
    }
elif DATABASE_URL:
    import dj_database_url

    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=600,
            ssl_require=env_bool("DATABASE_SSL_REQUIRE", True),
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "farm_manager"),
            "USER": os.getenv("POSTGRES_USER", "farm_manager"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", "farm_manager_dev"),
            "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }

# Partagé entre les processus gunicorn : sert à compter les tentatives de connexion.
if DEBUG or USE_SQLITE:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.db.DatabaseCache",
            "LOCATION": "django_cache",
        }
    }

AUTHENTICATION_BACKENDS = ["apps.accounts.security.ThrottledModelBackend"]
# Render passe par Cloudflare, qui fixe lui-même cet en-tête.
TRUSTED_CLIENT_IP_HEADER = os.getenv(
    "TRUSTED_CLIENT_IP_HEADER",
    "HTTP_CF_CONNECTING_IP" if os.getenv("RENDER") else "",
)

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "Africa/Bamako"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"


def _normalize_origins(raw: str) -> list[str]:
    out: list[str] = []
    for part in raw.split(","):
        origin = part.strip().rstrip("/")
        if not origin:
            continue
        if origin.startswith("http://") or origin.startswith("https://"):
            out.append(origin)
        else:
            out.append(f"https://{origin}")
    return out


CORS_ALLOWED_ORIGINS = _normalize_origins(
    os.getenv(
        "DJANGO_CORS_ALLOWED_ORIGINS",
        "http://localhost:4200,http://127.0.0.1:4200,https://farmer-web.onrender.com",
    )
)
# fromService host / suffixes Render (farmer-web-xxxx) : regex de secours
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https://farmer-web(?:-[a-z0-9]+)?\.onrender\.com$",
]
CORS_ALLOW_CREDENTIALS = True
# Header multi-ferme envoyé par le web et le mobile
CORS_ALLOW_HEADERS = (
    "accept",
    "authorization",
    "content-type",
    "user-agent",
    "x-csrftoken",
    "x-requested-with",
    "x-farm-id",
)
# Dev : autoriser tout origin local (proxy Angular + LAN)
if DEBUG:
    CORS_ALLOW_ALL_ORIGINS = True

CSRF_TRUSTED_ORIGINS = _normalize_origins(
    os.getenv(
        "DJANGO_CSRF_TRUSTED_ORIGINS",
        os.getenv(
            "DJANGO_CORS_ALLOWED_ORIGINS",
            "http://localhost:4200,http://127.0.0.1:4200,https://farmer-web.onrender.com",
        ),
    )
)
if "https://farmer-web.onrender.com" not in CSRF_TRUSTED_ORIGINS:
    CSRF_TRUSTED_ORIGINS.append("https://farmer-web.onrender.com")


# Behind Render / TLS terminators
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 30 * 24 * 3600

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "apps.common.pagination.StandardPagination",
    "DEFAULT_THROTTLE_RATES": {
        "signup": "20/hour",
        "password_reset": "20/hour",
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=int(os.getenv("ACCESS_TOKEN_LIFETIME_MINUTES", "60"))
    ),
    "REFRESH_TOKEN_LIFETIME": timedelta(
        days=int(os.getenv("REFRESH_TOKEN_LIFETIME_DAYS", "7"))
    ),
    "ROTATE_REFRESH_TOKENS": False,
    "BLACKLIST_AFTER_ROTATION": False,
    "UPDATE_LAST_LOGIN": True,
    # Changer de mot de passe ferme les sessions ouvertes ailleurs.
    "CHECK_REVOKE_TOKEN": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "TOKEN_OBTAIN_SERIALIZER": "apps.accounts.serializers.LoginTokenObtainPairSerializer",
}

# Courriels (mot de passe oublié). Sans EMAIL_HOST, l'application oriente vers le
# propriétaire ou l'administrateur de la ferme, qui donne un mot de passe provisoire.
FRONTEND_URL = os.getenv(
    "FRONTEND_URL",
    "http://127.0.0.1:4200" if DEBUG else "https://farmer-web.onrender.com",
).rstrip("/")
EMAIL_HOST = os.getenv("EMAIL_HOST", "")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
EMAIL_TIMEOUT = 15
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "FARM MANAGER <no-reply@localhost>")
EMAIL_BACKEND = (
    "django.core.mail.backends.smtp.EmailBackend"
    if EMAIL_HOST
    else "django.core.mail.backends.console.EmailBackend"
)
PASSWORD_RESET_BY_EMAIL = bool(EMAIL_HOST) or DEBUG
PASSWORD_RESET_TIMEOUT = 3600
EMAIL_SEND_ASYNC = not DEBUG

# Alertes d'erreurs (facultatif)
SENTRY_DSN = os.getenv("SENTRY_DSN", "")
if SENTRY_DSN:
    import sentry_sdk

    sentry_sdk.init(
        dsn=SENTRY_DSN,
        release=os.getenv("RENDER_GIT_COMMIT") or None,
        send_default_pii=False,
        # Les corps de requête contiennent mots de passe et données de ferme.
        max_request_body_size="never",
        include_local_variables=False,
    )

SPECTACULAR_SETTINGS = {
    "TITLE": "FARM MANAGER API",
    "DESCRIPTION": "API centrale ERP d'élevage — multi-fermes (SaaS).",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {"class": "logging.StreamHandler"},
    },
    "loggers": {
        "django.request": {
            "handlers": ["console"],
            "level": "ERROR",
            "propagate": False,
        },
        "django.db.backends": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
    },
}

# Custom header used by clients to indicate the active farm.
ACTIVE_FARM_HEADER = "HTTP_X_FARM_ID"
