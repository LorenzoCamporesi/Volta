import copy
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "helper"))
import radio

MODELS = [
    {"id": "deepseek/deepseek-v4-flash", "type": "llm", "supported_parameters": ["tools"], "selectable": True},
    {"id": "deepseek/deepseek-v4.1-flash", "type": "llm", "supported_parameters": ["tools"], "selectable": True},
    {"id": "deepseek/deepseek-v4.2-flash:free", "type": "llm", "supported_parameters": ["tools"], "selectable": True},
    {"id": "deepseek/deepseek-v9-flash", "type": "llm", "supported_parameters": ["tools"], "selectable": False},
    {"id": "unrelated/flash", "type": "llm", "supported_parameters": ["tools"], "selectable": True},
]


class FakeEnvai(radio.Envai):
    def __init__(self):
        super().__init__({"base": "https://example.org", "model": ""}, "envai_sk_synthetic")
        self.resources = {"agents": [], "teams": [], "workspaces": [], "models": copy.deepcopy(MODELS)}
        self.writes = []
        self.fail_after_creation = None

    def json(self, path, method="GET", value=None):
        route = path.removeprefix("/api/v1/").split("/")
        resource = route[0]
        if method == "GET":
            if len(route) == 1:
                return {"data": copy.deepcopy(self.resources[resource])}
            return {"data": copy.deepcopy(next(item for item in self.resources[resource] if item["id"] == route[1]))}
        if method != "POST" or len(route) != 1 or resource not in {"agents", "teams", "workspaces"}:
            raise AssertionError(f"Unexpected mutation {method} {path}")
        prefix = {"agents": "agt_", "teams": "team_", "workspaces": "wsp_"}[resource]
        item = {**copy.deepcopy(value), "id": prefix + str(len(self.resources[resource]) + 1)}
        if resource == "agents":
            item["permissions"] = []
        self.resources[resource].append(item)
        self.writes.append((resource, copy.deepcopy(value)))
        if self.fail_after_creation == resource:
            self.fail_after_creation = None
            raise radio.RadioError("Response lost after creation")
        return {"data": copy.deepcopy(item)}


class ProvisionTest(unittest.TestCase):
    def test_creates_only_safe_resources_and_reuses_them(self):
        server = FakeEnvai()
        first = server.provision()
        self.assertEqual(first, {"workspace": "wsp_1", "team": "team_1", "model": "deepseek/deepseek-v4.1-flash"})
        self.assertEqual([resource for resource, _ in server.writes], ["agents", "teams", "workspaces"])
        created_agent = server.writes[0][1]
        self.assertEqual(created_agent["mode"], "primary")
        self.assertEqual(created_agent["tools_enabled"], [])
        self.assertEqual(created_agent["external_tools_enabled"], [])
        self.assertFalse(created_agent["can_write_knowledge"])
        self.assertFalse(created_agent["can_write_skills"])
        self.assertEqual(server.writes[1][1]["orchestrator_id"], "agt_1")
        self.assertEqual(server.writes[1][1]["members"], [])
        self.assertEqual(server.provision(), first)
        self.assertEqual(len(server.writes), 3)

    def test_recovers_lost_response_without_recreating_resources(self):
        for resource in ("agents", "teams", "workspaces"):
            with self.subTest(resource=resource):
                server = FakeEnvai()
                server.fail_after_creation = resource
                with self.assertRaises(radio.RadioError):
                    server.provision()
                self.assertEqual(server.provision()["workspace"], "wsp_1")
                self.assertEqual(len(server.writes), 3)

    def test_unrelated_resource_collision_does_not_mutate_anything(self):
        for resource, name in (("agents", "volta-dj"), ("teams", "volta-dj"), ("workspaces", "Volta DJ")):
            with self.subTest(resource=resource):
                server = FakeEnvai()
                server.resources[resource].append({"name": name, "id": "unrelated"})
                with self.assertRaisesRegex(radio.RadioError, "was not created by Volta DJ"):
                    server.provision()
                self.assertEqual(server.writes, [])

    def test_detects_unsafe_modification_and_duplicate_workspaces(self):
        server = FakeEnvai()
        server.provision()
        server.resources["agents"][0]["tools_enabled"] = [{"name": "cron"}]
        with self.assertRaisesRegex(radio.RadioError, "must have no tools"):
            server.provision()
        self.assertEqual(len(server.writes), 3)
        server.resources["agents"][0]["tools_enabled"] = []
        server.resources["workspaces"].append({**server.resources["workspaces"][0], "id": "wsp_duplicate"})
        with self.assertRaisesRegex(radio.RadioError, "duplicate"):
            server.provision()
        self.assertEqual(len(server.writes), 3)

    def test_renamed_managed_resources_are_not_duplicated(self):
        server = FakeEnvai()
        first = server.provision()
        for key in ("agents", "teams", "workspaces"):
            server.resources[key][0]["name"] = "User renamed " + key
        self.assertEqual(server.provision(), first)
        self.assertEqual(len(server.writes), 3)

    def test_model_selection_never_silently_substitutes(self):
        server = FakeEnvai()
        server.config["model"] = "not-present"
        with self.assertRaisesRegex(radio.RadioError, "requested model"):
            server.provision()
        self.assertFalse(server.writes)
        server.config["model"] = "unrelated/flash"
        self.assertEqual(server.provision()["model"], "unrelated/flash")
        self.assertEqual(server.writes[0][1]["model"], "unrelated/flash")
        server.config["model"] = "deepseek/deepseek-v4.1-flash"
        self.assertEqual(server.provision()["model"], "deepseek/deepseek-v4.1-flash")
        self.assertEqual(len(server.writes), 3)


if __name__ == "__main__":
    unittest.main()
