"""Prépare une base SQLite jetable avec la ferme démo, puis lance l'API sur :8011."""

import os
import subprocess
import sys
from pathlib import Path

backend = Path(os.environ["BACKEND_DIR"])
db = Path(os.environ["SQLITE_PATH"])
db.parent.mkdir(parents=True, exist_ok=True)
db.unlink(missing_ok=True)

manage = [sys.executable, "manage.py"]
for args in (["migrate", "--noinput", "-v", "0"], ["seed_demo_platform"]):
    subprocess.run(manage + args, cwd=backend, check=True)
sys.exit(subprocess.call(manage + ["runserver", "127.0.0.1:8011", "--noreload"], cwd=backend))
