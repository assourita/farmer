import os
import sys

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()


def _is_manage_py() -> bool:
    return bool(sys.argv) and str(sys.argv[0]).endswith("manage.py")


def bootstrap_database() -> None:
    """Migrate (+ seed) au boot WSGI.

    Le dashboard Render peut encore lancer gunicorn directement, sans start.sh.
    """
    if _is_manage_py():
        return
    if not os.getenv("RENDER") and os.getenv("RUN_MIGRATIONS") != "1":
        return

    from django.contrib.auth import get_user_model
    from django.core.management import call_command

    print("==> migrate (wsgi bootstrap)", flush=True)
    call_command("migrate", interactive=False, verbosity=1)

    seed = os.getenv("SEED_DEMO", "").strip().lower()
    if seed in {"1", "true", "yes", "on"}:
        print("==> seed_demo_platform", flush=True)
        try:
            call_command("seed_demo_platform")
        except Exception as exc:  # noqa: BLE001
            print(f"==> WARNING seed failed: {exc}", flush=True)

    print("==> users:", get_user_model().objects.count(), flush=True)


bootstrap_database()
