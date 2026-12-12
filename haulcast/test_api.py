import json
from unittest.mock import patch
from urllib.error import URLError
from urllib.parse import parse_qs, urlparse

from django.core.cache import cache
from django.test import SimpleTestCase

from .api import provider_url


class GatewayTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def post(self, service, data):
        return self.client.post(f"/api/{service}/", data, content_type="application/json")

    def test_truck_costing_and_alternates(self):
        url = provider_url("routes", {"points": [[39, -105], [41, -112]]})
        payload = json.loads(parse_qs(urlparse(url).query)["json"][0])
        self.assertEqual((payload["costing"], payload["alternates"], payload["units"]), ("truck", 2, "miles"))

    def test_rejects_bad_coordinates_and_time_windows(self):
        self.assertEqual(self.post("routes", {"points": [[True, 1], [91, 4]]}).status_code, 400)
        self.assertEqual(self.post("weather", {"points": [[0, 0]], "start": "2026-03-01", "end": "2026-03-17"}).status_code, 400)

    @patch("haulcast.api.urlopen")
    def test_successful_provider_responses_are_cached(self, upstream):
        upstream.return_value.__enter__.return_value.read.return_value = b'{"results":[]}'
        for _ in range(2):
            self.assertEqual(self.post("places", {"name": "Denver"}).json(), {"results": []})
        self.assertEqual(upstream.call_count, 1)

    @patch("haulcast.api.urlopen", side_effect=URLError("timeout"))
    def test_outage_is_explicit(self, upstream):
        self.assertEqual(self.post("places", {"name": "Denver"}).status_code, 503)
