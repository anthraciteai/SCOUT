"""Bedrock spend controls: answer-only text, output caps, light jobs, token ledger."""
import json

from app import bedrock_client, usage_meter
from app.identity import Identity
from app.identity.models import set_identity


class FakeVault:
    def __init__(self):
        self.store: dict[str, str] = {}

    def read_json(self, key):
        raw = self.store.get(key, "")
        return json.loads(raw) if raw.strip() else None

    def write_json(self, key, obj, *, compact=False):
        self.store[key] = json.dumps(obj)


def test_content_text_drops_reasoning_when_an_answer_exists():
    parts = [{"reasoningContent": {"reasoningText": {"text": "thinking..."}}}, {"text": '{"ok": 1}'}]
    assert bedrock_client._content_text(parts) == '{"ok": 1}'
    only_reasoning = [{"reasoningContent": {"reasoningText": {"text": '{"ok": 2}'}}}]
    assert bedrock_client._content_text(only_reasoning) == '{"ok": 2}'


def test_max_tokens_respects_the_callers_budget():
    assert bedrock_client._max_tokens_for("openai.gpt-oss-120b-1:0", 700) == 1724
    assert bedrock_client._max_tokens_for("amazon.nova-lite-v1:0", 700) == 700
    assert bedrock_client._max_tokens_for("openai.gpt-oss-120b-1:0", 9000) == 8192
    assert bedrock_client._max_tokens_for("openai.gpt-oss-120b-1:0") == 8192


def test_light_jobs_ask_gpt_oss_for_low_reasoning():
    msgs = [{"role": "user", "content": "hi"}]
    light = bedrock_client._converse_kwargs(msgs, temperature=0.2, json_mode=True, mid="openai.gpt-oss-120b-1:0", light=True)
    heavy = bedrock_client._converse_kwargs(msgs, temperature=0.2, json_mode=True, mid="openai.gpt-oss-120b-1:0")
    nova = bedrock_client._converse_kwargs(msgs, temperature=0.2, json_mode=True, mid="amazon.nova-lite-v1:0", light=True)
    assert light["additionalModelRequestFields"] == {"reasoning_effort": "low"}
    assert "additionalModelRequestFields" not in heavy
    assert "additionalModelRequestFields" not in nova


def test_token_ledger_rolls_up_per_company_and_op(monkeypatch):
    v = FakeVault()
    monkeypatch.setattr(usage_meter, "get_vault", lambda: v)
    set_identity(Identity(user_id="ken", company_id="acme", display_name="Ken"))
    try:
        with usage_meter.metered("council_run"):
            usage_meter.record_tokens("openai.gpt-oss-120b-1:0", 1_000_000, 0)
        usage_meter.record_tokens("openai.gpt-oss-120b-1:0", 0, 1_000_000)
        usage_meter.record_event(op="council_run", company_id="acme", user_id="ken")
    finally:
        set_identity(None)

    month = usage_meter.month_usage("acme")
    assert month["tokens"]["openai.gpt-oss-120b-1:0"]["calls"] == 2
    assert round(month["usd"], 2) == 0.75
    assert round(month["usd_by_op"]["council_run"], 2) == 0.15
    assert round(month["usd_by_op"]["other"], 2) == 0.60
    assert usage_meter.count_month(op="council_run", company_id="acme") == 1
