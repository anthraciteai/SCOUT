"""Scout Commons (app.commons) — the portable utility library."""
from app.commons import (
    clamp01,
    clamp_int,
    clean_str_list,
    dedupe,
    extract_json_object,
    sha16,
    sha_hex,
    strip_code_fence,
    strip_html,
    to_bool,
    tokenize,
)


# ---- jsonx ----
def test_extract_json_object_fenced_and_truncated():
    assert extract_json_object('```json\n{"a": 1}\n```')["a"] == 1
    # Truncated object is best-effort closed.
    out = extract_json_object('{"persona_read": "ok", "sparks": [{"title": "one"')
    assert out.get("persona_read") == "ok"
    assert extract_json_object("not json") == {"raw": "not json"}


def test_strip_code_fence():
    assert strip_code_fence('```json\n{"go": true}\n```') == '{"go": true}'
    assert strip_code_fence("plain text") == "plain text"


# ---- coerce ----
def test_to_bool_and_clamp01():
    assert to_bool("Yes") is True and to_bool("0") is False
    assert to_bool(None, default=True) is True
    assert clamp01(5) == 1.0 and clamp01(-1) == 0.0 and clamp01("bad") == 0.0


def test_clamp_int_rounds_clamps_and_defaults():
    assert clamp_int(7.6, 1, 9) == 8
    assert clamp_int(99, 0, 10) == 10
    assert clamp_int("bad", 0, 10, default=3) == 3
    assert clamp_int(None, 0, 10) is None  # None default is allowed


def test_clean_str_list_trims_caps_and_coerces_scalar():
    assert clean_str_list("one") == ["one"]
    assert clean_str_list(["a", "  ", "b"], 1) == ["a"]
    assert clean_str_list(123) == []


# ---- hashing ----
def test_sha_is_stable_and_truncates():
    assert sha16("x") == sha16("x")
    assert len(sha16("x")) == 16
    assert sha_hex(b"x", 8) == sha_hex("x", 8)  # bytes == str bytes


# ---- text ----
def test_text_helpers():
    assert strip_html("<p>hi <b>there</b></p>").strip() == "hi  there".strip()
    assert "autonomous" in tokenize("The Autonomous drone")
    assert "the" not in tokenize("the drone")
    assert dedupe(["AI", "ai", "ML"]) == ["AI", "ML"]
