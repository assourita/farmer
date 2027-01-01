"""Chaque lecture en base coûte cher quand la base est loin du serveur."""

from unittest.mock import patch

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.bootstrap import prepare_database
from apps.farms.demo_seed import seed_demo_platform
from apps.farms.models import FarmMembership
from apps.permissions.models import Role


class QueryBudgetTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.demo = seed_demo_platform()

    def client_for(self, code):
        client = APIClient()
        client.force_authenticate(self.demo["users"][code])
        client.credentials(HTTP_X_FARM_ID=str(self.demo["farm"].id))
        return client

    def test_roles_list_only_reads(self):
        client = self.client_for("OWNER")
        with CaptureQueriesContext(connection) as queries:
            res = client.get("/api/farms/roles/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            [r["code"] for r in res.data], ["COURIER", "FARM_MANAGER", "OWNER"]
        )
        self.assertLess(len(queries), 12)
        self.assertFalse([q for q in queries if q["sql"].startswith(("UPDATE", "INSERT"))])

    def test_roles_list_recreates_a_missing_role(self):
        Role.objects.filter(farm=self.demo["farm"], code="COURIER").update(code="OLD")
        res = self.client_for("OWNER").get("/api/farms/roles/")
        self.assertEqual(len(res.data), 3)

    def test_losing_a_membership_closes_the_farm_at_once(self):
        client = self.client_for("FARM_MANAGER")
        self.assertEqual(client.get("/api/invoices/").status_code, 200)
        FarmMembership.objects.filter(user=self.demo["users"]["FARM_MANAGER"]).update(
            is_active=False
        )
        self.assertEqual(client.get("/api/invoices/").status_code, 403)

    def test_restart_changes_nothing_when_all_is_ready(self):
        with patch.dict("os.environ", {"SEED_DEMO": "true"}):
            with CaptureQueriesContext(connection) as queries:
                prepare_database(log=lambda _m: None)
        self.assertLess(len(queries), 30)

    def test_restart_aligns_outdated_roles(self):
        role = Role.objects.get(farm=self.demo["farm"], code="FARM_MANAGER")
        before = role.permissions.count()
        role.permissions.remove(role.permissions.first())
        prepare_database(log=lambda _m: None)
        self.assertEqual(role.permissions.count(), before)
