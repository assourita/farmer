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

    # Chaque processus gunicorn passe ici : un seul à la fois touche à la base.
    import fcntl
    import tempfile

    from apps.accounts.bootstrap import prepare_database

    with open(os.path.join(tempfile.gettempdir(), "farm-prepare.lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        prepare_database(log=lambda message: print(message, flush=True))

    # Avec « --preload », les processus sont créés après cette étape : une connexion
    # laissée ouverte serait partagée entre eux et la première requête échouerait.
    from django.db import connections

    connections.close_all()


bootstrap_database()
