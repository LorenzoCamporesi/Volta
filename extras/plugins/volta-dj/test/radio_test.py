import datetime as dt
import io
import json
import pathlib
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "helper"))
import radio

NOW = dt.datetime(2027, 1, 1, 17, tzinfo=dt.timezone.utc)
URL = "https://example.org/feed.xml"


def frame(seq, kind, data=None, agent=None, turn="cmpl_test"):
    return b"data: " + json.dumps({"v": 3, "chat_id": "cht_test", "turn_id": turn, "seq": seq, "type": kind, "data": data or {}, "agent": agent}).encode() + b"\n\n"


class RadioTest(unittest.TestCase):
    def test_feed_fresh_and_changed_news(self):
        def item(date):
            return f'<rss><channel><item><title>A &amp; B</title><link>https://example.org/story</link><pubDate>{date}</pubDate><description><![CDATA[<p>New information.</p>]]></description></item></channel></rss>'.encode()
        first = radio.parse_feed(item("Fri, 01 Jan 2027 15:00:00 GMT"), URL, NOW)
        changed = radio.parse_feed(item("Fri, 01 Jan 2027 16:00:00 GMT"), URL, NOW)
        self.assertEqual(first[0]["summary"], "New information.")
        self.assertNotEqual(first[0]["id"], changed[0]["id"])
        self.assertFalse(radio.parse_feed(item("Thu, 01 Jan 2026 15:00:00 GMT"), URL, NOW))
        self.assertFalse(radio.parse_feed(item(""), URL, NOW))
        with self.assertRaises(radio.RadioError):
            radio.parse_feed(b'<!DOCTYPE x [<!ENTITY z "bad">]><rss/>', URL, NOW)

    def test_atom_and_invalid_links(self):
        data = b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>News</title><updated>2027-01-01T16:00:00Z</updated><link href="/article"/><summary>Fact.</summary></entry></feed>'
        self.assertEqual(radio.parse_feed(data, URL, NOW)[0]["url"], "https://example.org/article")
        self.assertFalse(radio.parse_feed(data.replace(b"/article", b"file:///bad"), URL, NOW))
        self.assertFalse(radio.parse_feed(data.replace(b"/article", b"https://other.example/story"), URL, NOW))
        with self.assertRaises(radio.RadioError):
            radio.parse_feed(b"<html><title>not a feed</title></html>", URL, NOW)

    def test_root_only_and_terminal(self):
        root = {"instance_id": "a", "parent_id": None}
        child = {"instance_id": "b", "parent_id": "a"}
        frames = frame(1, "turn.started") + frame(2, "agent.started", agent=root) + frame(3, "agent.text.done", {"text": "child"}, child) + frame(4, "agent.text.done", {"text": "root"}, root) + frame(5, "turn.completed")
        self.assertEqual(radio.read_turn(io.BytesIO(frames), "cht_test", "cmpl_test"), "root")
        for broken in (frames.replace(frame(3, "agent.text.done", {"text": "child"}, child), b""), frames.rsplit(b"data: ", 1)[0], frames.replace(b"turn.completed", b"turn.failed"), frame(1, "agent.tool.request")):
            with self.assertRaises(radio.RadioError):
                radio.read_turn(io.BytesIO(broken), "cht_test", "cmpl_test")

    def test_no_paid_call_when_no_fresh_news(self):
        with patch.object(radio, "feeds", return_value=([], 0)), patch.object(radio.Envai, "turn") as turn:
            self.assertEqual(radio.bulletin({}, "key", []), {"text": "", "sources": [], "failed": 0})
            turn.assert_not_called()

    def test_only_selected_source_ids_can_be_returned(self):
        item = {"id": "a", "url": "https://example.org/a", "title": "A", "source": "example.org", "summary": "Fact.", "published": NOW.isoformat()}
        with patch.object(radio, "feeds", return_value=([item], 0)), patch.object(radio.Envai, "turn", return_value='{"text":"News","ids":["invented"]}'):
            with self.assertRaises(radio.RadioError):
                radio.bulletin({"base": "https://example.org"}, "envai_sk_test", [])
        with patch.object(radio, "feeds", return_value=([item], 0)), patch.object(radio.Envai, "turn", return_value='{"text":"News","ids":["a"]}'):
            self.assertEqual(radio.bulletin({"base": "https://example.org"}, "envai_sk_test", [])["sources"], [item])

    def test_redirect_and_unsafe_origin_rejected(self):
        for url in ("http://example.org", "https://user@example.org", "https://example.org/api/v1", "https://example.org?key=x"):
            with self.assertRaises(radio.RadioError):
                radio.https_url(url, origin=True)
        with self.assertRaises(radio.RadioError):
            radio.NoRedirect().redirect_request(None, None, 302, "", {}, "https://another.example")

    def test_no_paid_turn_when_team_has_tools(self):
        envai = radio.Envai({"base": "https://example.org", "workspace": "wsp_test", "team": "team_test"}, "envai_sk_test")
        with patch.object(envai, "json", side_effect=[{"data": {"orchestrator_id": "agt_test", "members": []}}, {"data": {"mode": "primary", "tools_enabled": ["cron"], "external_tools_enabled": [], "permissions": {}, "can_write_knowledge": False, "can_write_skills": False}}]) as http:
            with self.assertRaises(radio.RadioError):
                envai.turn("prompt")
            self.assertEqual(http.call_count, 2)
            self.assertTrue(all(len(call.args) == 1 for call in http.call_args_list))

    def test_exact_model_endpoint_and_root_result(self):
        class Response(io.BytesIO):
            headers = {"X-Envai-Contract-Version": "3", "Content-Type": "text/event-stream"}
        envai = radio.Envai({"base": "https://example.org", "workspace": "wsp_test", "team": "team_test", "model": "deepseek/flash"}, "envai_sk_test")
        root = {"instance_id": "a", "parent_id": None}
        with patch.object(envai, "safe_team"), patch.object(envai, "json", side_effect=[{"data": {"id": "cht_test"}}, {"status": "accepted", "turn_id": "cmpl_test"}]) as http, patch.object(envai, "http", return_value=Response(frame(1, "agent.started", agent=root) + frame(2, "agent.text.done", {"text": "result"}, root) + frame(3, "turn.completed"))):
            self.assertEqual(envai.turn("prompt"), "result")
            self.assertEqual(http.call_args_list[1].args, ("/api/v1/atp/v3/chats/cht_test/messages-with-model", "POST", {"message": "prompt", "model": "deepseek/flash"}))


if __name__ == "__main__":
    unittest.main()
