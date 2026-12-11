"""Per-company product voices: selection, council orchestration, brief normalization."""
import asyncio
import json

import pytest

from app import agents
from app.agents import company_agents, council
from app.routers.analysis import _common


class FakeVault:
    def __init__(self, products=None):
        self.store: dict[str, str] = {}
        if products is not None:
            self.store["companies/acme/products.json"] = json.dumps({"products": products})

    def read_text(self, key):
        return self.store.get(key, "")

    def read_json(self, key):
        raw = self.store.get(key, "")
        return json.loads(raw) if raw.strip() else None

    def write_json(self, key, obj, *, compact=False):
        self.store[key] = json.dumps(obj)


PRODUCTS = [
    {"id": "hawk", "name": "Hawk", "summary": "Radar tracking", "prompt": "Fits radar topics.",
     "keywords": ["radar", "tracking"]},
    {"id": "otter", "name": "Otter", "summary": "Undersea sensing", "prompt": "", "keywords": ["sonar", "undersea"]},
    {"id": "lynx", "name": "Lynx", "summary": "Vision AI", "prompt": "", "keywords": ["computer vision"]},
    {"id": "mole", "name": "Mole", "summary": "Tunnel mapping", "prompt": "", "keywords": ["lidar"], "enabled": False},
    {"id": "flint", "name": "Flint", "summary": "Clashes with a fixed voice", "prompt": "", "keywords": []},
]


@pytest.fixture
def vault(monkeypatch):
    v = FakeVault(PRODUCTS)
    monkeypatch.setattr(company_agents, "get_vault", lambda: v)

    async def no_embed(text, **_):
        return None

    monkeypatch.setattr(company_agents.ollama_client, "embed", no_embed)
    return v


def test_load_products_skips_disabled_and_renames_fixed_clash(vault):
    names = [p["name"] for p in company_agents.load_products("acme")]
    assert names == ["Hawk", "Otter", "Lynx", "Flint (product)"]
    all_names = [p["name"] for p in company_agents.load_products("acme", include_disabled=True)]
    assert "Mole" in all_names


def test_select_products_ranks_by_keywords_and_honors_include(vault):
    topic = "Develop undersea sonar arrays with radar cueing for maritime tracking."
    picked, scores = asyncio.run(company_agents.select_products("acme", topic, k=2))
    assert [p["name"] for p in picked] == ["Hawk", "Otter"]
    assert scores["Lynx"] == 0

    picked, _ = asyncio.run(company_agents.select_products("acme", topic, k=1, include=["lynx"]))
    assert [p["name"] for p in picked] == ["Hawk", "Lynx"]


def test_select_products_without_signal_takes_first_k(vault):
    picked, _ = asyncio.run(company_agents.select_products("acme", "Quantum batteries.", k=2))
    assert [p["name"] for p in picked] == ["Hawk", "Otter"]


def test_analyze_topic_runs_picked_products_plus_fixed_voices(vault, monkeypatch):
    systems: list[str] = []

    async def fake_chat_json(system, prompt, **_):
        systems.append(system)
        return {"signal": "green", "fit_score": 70, "recommendation": "GO"}

    async def fake_model():
        return "test-model"

    monkeypatch.setattr(council.ollama_client, "chat_json", fake_chat_json)
    monkeypatch.setattr(company_agents.ollama_client, "chat_json", fake_chat_json)
    monkeypatch.setattr(council.ollama_client, "resolve_model", fake_model)

    topic = {"topicTitle": "Radar tracking of small UAS", "objective": "radar tracking"}
    out = asyncio.run(council.analyze_topic(topic, "ME: radar engineer", company_id="acme", k=3))

    assert out["products_used"] == ["Hawk"]
    assert list(out["agents"]) == ["Hawk", "Collier", "Hewer", "Flint"]
    assert out["agents"]["Hawk"]["_kind"] == "product"
    # 1 product + Collier + Hewer + Flint + chair
    assert len(systems) == 5
    assert "HAWK" in systems[0]
    assert "- Hawk: Radar tracking" in systems[-1]
    assert "win_probability" in systems[-1]


def test_normalize_brief_uses_the_weighed_products():
    products = {"Hawk": {"confidence": 80}, "Otter": {"confidence": 30}}
    brief = agents._normalize_brief(
        {"recommended_product": "hawk", "completion_odds": {"HAWK": 77}}, products
    )
    assert brief["recommended_product"] == "Hawk"
    assert brief["completion_odds"] == {"Hawk": 77, "Otter": 30}


def test_products_changed_detects_edits(vault, monkeypatch):
    used = [p for p in company_agents.load_products("acme") if p["name"] == "Hawk"]
    result = {"products_used": ["Hawk"], "products_sha": company_agents.products_sha(used)}
    assert _common.products_changed(result, "acme") is False

    edited = json.loads(vault.store["companies/acme/products.json"])
    edited["products"][0]["prompt"] = "Now only fits naval radar."
    vault.store["companies/acme/products.json"] = json.dumps(edited)
    assert _common.products_changed(result, "acme") is True
    assert _common.products_changed({"agents": {}}, "acme") is False
