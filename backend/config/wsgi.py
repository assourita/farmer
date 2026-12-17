import os
import sys

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()


def bootstrap_database() -> None:
    """Prépare la base si Render lance gunicorn directement, sans start.sh."""
    if sys.argv and str(sys.argv[0]).endswith("manage.py"):
        return
    if os.getenv("DATABASE_PREPARED") == "1":
        return
    if not os.getenv("RENDER") and os.getenv("RUN_MIGRATIONS") != "1":
        return

    from apps.accounts.bootstrap import prepare_database

    prepare_database(log=lambda message: print(message, flush=True))


bootstrap_database()
