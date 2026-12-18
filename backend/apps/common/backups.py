"""Sauvegarde portable de la base (JSON compressé, indépendant du moteur).

``pg_dump`` reste préférable pour une très grosse base ; ce format-ci se
restaure aussi bien sur PostgreSQL que sur SQLite et se vérifie facilement.
"""

from __future__ import annotations

import gzip
import hashlib
import io
import json
import os
from datetime import datetime
from pathlib import Path

from django.conf import settings
from django.core import management
from django.utils import timezone

# Données reconstruites ou sans valeur métier.
EXCLUDED = [
    "contenttypes",
    "auth.permission",
    "sessions",
    "admin.logentry",
]


def backup_dir() -> Path:
    path = Path(os.getenv("BACKUP_DIR", settings.BASE_DIR / "backups"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def create_backup(directory: Path | None = None) -> Path:
    directory = directory or backup_dir()
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M%S")
    target = directory / f"farm-manager-{stamp}.json.gz"
    buffer = io.StringIO()
    management.call_command(
        "dumpdata",
        exclude=EXCLUDED,
        natural_foreign=True,
        natural_primary=False,
        format="json",
        stdout=buffer,
    )
    raw = buffer.getvalue().encode()
    with gzip.open(target, "wb") as fh:
        fh.write(raw)
    meta = {
        "created_at": timezone.now().isoformat(),
        "objects": len(json.loads(raw)),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }
    target.with_suffix(".meta.json").write_text(json.dumps(meta, indent=2))
    return target


def prune_backups(directory: Path | None = None, keep: int = 14) -> list[Path]:
    directory = directory or backup_dir()
    files = sorted(directory.glob("farm-manager-*.json.gz"), reverse=True)
    removed = []
    for old in files[keep:]:
        old.unlink(missing_ok=True)
        old.with_suffix(".meta.json").unlink(missing_ok=True)
        removed.append(old)
    return removed


def verify_backup(path: Path) -> dict:
    """Relit l'archive et contrôle son empreinte."""
    with gzip.open(path, "rb") as fh:
        raw = fh.read()
    objects = json.loads(raw)
    meta_path = path.with_suffix(".meta.json")
    if meta_path.exists():
        meta = json.loads(meta_path.read_text())
        if meta["sha256"] != hashlib.sha256(raw).hexdigest():
            raise ValueError("Empreinte différente : archive corrompue.")
    return {"objects": len(objects), "file": str(path)}


def restore_backup(path: Path) -> int:
    """Remplace le contenu de la base par celui de l'archive."""
    verify_backup(path)
    tmp = path.with_name(path.name.replace(".json.gz", f".restore-{datetime.now():%H%M%S}.json"))
    with gzip.open(path, "rb") as fh:
        tmp.write_bytes(fh.read())
    try:
        management.call_command("flush", interactive=False, verbosity=0)
        management.call_command("loaddata", str(tmp), verbosity=0)
    finally:
        tmp.unlink(missing_ok=True)
    return verify_backup(path)["objects"]


def latest_backup(directory: Path | None = None) -> dict | None:
    directory = directory or backup_dir()
    files = sorted(directory.glob("farm-manager-*.json.gz"), reverse=True)
    if not files:
        return None
    meta_path = files[0].with_suffix(".meta.json")
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    return {"file": files[0].name, **meta}
