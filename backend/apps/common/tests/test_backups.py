"""La sauvegarde se restaure à l'identique."""

import gzip

import pytest
from django.core.management import call_command

from apps.accounts.models import User
from apps.common.backups import create_backup, latest_backup, prune_backups, restore_backup, verify_backup
from apps.farms.demo_seed import seed_demo_platform
from apps.farms.models import Farm

pytestmark = pytest.mark.django_db(transaction=True)


def test_backup_then_restore_roundtrip(tmp_path):
    seed_demo_platform()
    users, farms = User.objects.count(), Farm.objects.count()
    path = create_backup(tmp_path)
    assert verify_backup(path)["objects"] > 0
    assert latest_backup(tmp_path)["file"] == path.name

    call_command("flush", interactive=False, verbosity=0)
    assert Farm.objects.count() == 0

    restore_backup(path)
    assert User.objects.count() == users
    assert Farm.objects.count() == farms


def test_corrupted_archive_is_refused(tmp_path):
    seed_demo_platform()
    path = create_backup(tmp_path)
    with gzip.open(path, "wb") as fh:
        fh.write(b'[{"model": "x"}]')
    with pytest.raises(ValueError):
        verify_backup(path)


def test_prune_keeps_latest(tmp_path):
    for i in range(3):
        (tmp_path / f"farm-manager-2026010{i}-000000.json.gz").write_bytes(b"")
    removed = prune_backups(tmp_path, keep=1)
    assert len(removed) == 2


def test_command(tmp_path, monkeypatch):
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    call_command("backup_database", keep=2)
    assert list(tmp_path.glob("*.json.gz"))
