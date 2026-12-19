import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import auth
from fastapi.testclient import TestClient
from backend.server import app


class DatabaseAuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "auth.sqlite3"
        self.path_patch = patch.object(auth, "AUTH_DATABASE_PATH", self.database_path)
        self.path_patch.start()
        auth.initialize_auth_database()

    def tearDown(self):
        self.path_patch.stop()
        self.temp_dir.cleanup()

    def test_only_the_six_configured_accounts_are_seeded(self):
        with auth._sqlite_connection() as connection:
            rows = connection.execute(
                "SELECT user_id, password_hash FROM auth_users ORDER BY user_id"
            ).fetchall()
        self.assertEqual(len(rows), 6)
        self.assertTrue(all(row["password_hash"].startswith("pbkdf2_sha256$") for row in rows))

    def test_planner_requires_matching_role_code_email_and_password(self):
        with patch.object(auth, "_verify_password", return_value=True):
            account = auth.authenticate_user(
                "demand_planner",
                "140000",
                "NAKULMURRAI41@GMAIL.COM",
                "test-input",
            )
        self.assertEqual(account["role"], "demand_planner")
        self.assertIsNone(account["store_id"])
        self.assertEqual(account["name"], "Demand Planner")

        with patch.object(auth, "_verify_password", return_value=True):
            self.assertIsNone(auth.authenticate_user("shop_network", "140000", "S1", "test-input"))
            self.assertIsNone(auth.authenticate_user("demand_planner", "150000", "S1", "test-input"))
            self.assertIsNone(auth.authenticate_user("demand_planner", "140000", "other@example.com", "test-input"))
        self.assertIsNone(auth.authenticate_user("demand_planner", "140000", "nakulmurrai41@gmail.com", "wrong"))

    def test_shop_identifier_matching_is_case_insensitive_and_store_scoped(self):
        with patch.object(auth, "_verify_password", return_value=True):
            account = auth.authenticate_user("shop_network", "150000", "s3", "test-input")
        self.assertEqual(account["store_id"], "S3")
        self.assertEqual(account["name"], "Shop S3")
        self.assertIsNone(auth.authenticate_user("shop_network", "150000", "S6", "test-input"))

    def test_session_token_is_stored_only_as_a_hash_and_can_be_revoked(self):
        token = auth.create_session("shop-S1")
        self.assertTrue(token)
        with auth._sqlite_connection() as connection:
            row = connection.execute(
                "SELECT token_hash FROM auth_sessions"
            ).fetchone()
        self.assertNotEqual(row["token_hash"], token)
        auth.revoke_session(token)
        with auth._sqlite_connection() as connection:
            count = connection.execute("SELECT COUNT(*) FROM auth_sessions").fetchone()[0]
        self.assertEqual(count, 0)

    def test_login_endpoint_returns_database_profile_and_rejects_invalid_credentials(self):
        with (
            patch.object(auth, "DATABASE_URL", None),
            patch.object(auth, "_verify_password", return_value=True),
            patch("backend.server.DATABASE_URL", None),
            TestClient(app) as client,
        ):
            response = client.post(
                "/api/auth/login",
                json={
                    "role": "shop_network",
                    "access_code": "150000",
                    "identifier": "s2",
                    "password": "test-input",
                },
            )
            self.assertEqual(response.status_code, 200)
            body = response.json()
            self.assertEqual(body["user"]["name"], "Shop S2")
            self.assertEqual(body["user"]["location"], "Branch S2")
            self.assertEqual(body["user"]["role"], "supermarket")
            self.assertNotIn("password", body)

            invalid = client.post(
                "/api/auth/login",
                json={
                    "role": "shop_network",
                    "access_code": "140000",
                    "identifier": "S2",
                    "password": "test-input",
                },
            )
            self.assertEqual(invalid.status_code, 401)
            self.assertEqual(
                invalid.json()["detail"],
                "Invalid access code, ID, or password.",
            )
            self.assertNotIn("140000", invalid.text)


if __name__ == "__main__":
    unittest.main()
