import os
import sys
import traceback

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()


def _is_manage_py() -> bool:
    return bool(sys.argv) and str(sys.argv[0]).endswith("manage.py")


def _should_seed(user_model) -> bool:
    seed = os.getenv("SEED_DEMO", "").strip().lower()
    if seed in {"1", "true", "yes", "on"}:
        return True
    # Render : recréer les comptes démo s'ils n'existent pas encore
    if os.getenv("RENDER") and not user_model.objects.filter(username="prop.ferme").exists():
        return True
    return False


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

    User = get_user_model()
    if _should_seed(User):
        print("==> seed_demo_platform", flush=True)
        try:
            call_command("seed_demo_platform")
        except Exception:
            traceback.print_exc()
            print("==> WARNING seed failed", flush=True)

    print("==> users:", User.objects.count(), flush=True)
    print(
        "==> demo prop.ferme:",
        User.objects.filter(username="prop.ferme").exists(),
        flush=True,
    )


bootstrap_database()
