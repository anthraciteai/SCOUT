from app.json_extract import extract_json_object, payload_empty


def test_plain_object():
    assert extract_json_object('{"a": 1, "b": "x"}') == {"a": 1, "b": "x"}


def test_fenced():
    text = 'Sure.\n```json\n{"sparks": [{"title": "A"}]}\n```\n'
    assert extract_json_object(text)["sparks"][0]["title"] == "A"


def test_empty_object_is_empty():
    assert payload_empty({})
    assert payload_empty({"persona_read": "", "sparks": [], "tools_in_play": []})
    assert not payload_empty({"persona_read": "hi"})
    assert not payload_empty({"sparks": [{"title": "x"}]})


def test_truncated_object_closed():
    raw = '{"persona_read": "ok", "sparks": [{"title": "one", "hook": "h"'
    out = extract_json_object(raw)
    assert out.get("persona_read") == "ok"
    assert isinstance(out.get("sparks"), list)


def test_garbage_becomes_raw():
    out = extract_json_object("not json at all")
    assert out == {"raw": "not json at all"}
