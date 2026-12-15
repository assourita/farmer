import os

# Force SQLite for automated tests so CI/local runs without Docker.
os.environ.setdefault("USE_SQLITE", "True")
