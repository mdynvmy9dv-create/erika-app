import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from staging_test_policy import permitted_staging_request


class StagingTestPolicyTest(unittest.TestCase):
    base = "https://erika-test-erika-app.vercel.app"

    def test_browser_never_writes_to_staging(self):
        for path in ("/api/inbox", "/api/chat", "/api/messages", "/api/threads",
                     "/api/threads/photo", "/api/admin/life", "/auth/logout"):
            for method in ("POST", "PATCH", "PUT", "DELETE"):
                self.assertFalse(permitted_staging_request(self.base, self.base + path, method))

    def test_api_probe_can_open_and_close_its_session_only(self):
        for path in ("/auth/owner", "/auth/logout"):
            self.assertTrue(permitted_staging_request(self.base, self.base + path, "POST", check_session=True))
        for path in ("/api/threads/photo", "/auth/logout?next=/api/chat"):
            self.assertFalse(permitted_staging_request(self.base, self.base + path, "POST", check_session=True))
        self.assertTrue(permitted_staging_request(self.base, self.base + "/api/messages?page=recent", "GET"))
        self.assertFalse(permitted_staging_request(self.base, "https://other.example/api/messages", "GET"))


if __name__ == "__main__":
    unittest.main()
