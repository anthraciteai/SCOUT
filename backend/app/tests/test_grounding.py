"""The shared no-fabrication grounding rule (grounding.py)."""
from app.grounding import GROUNDING_RULE, with_grounding


def test_rule_is_nonempty_and_forbids_invention():
    low = GROUNDING_RULE.lower()
    assert low.startswith("grounding")
    assert "invent" in low
    # Names the concrete things an agent must never fabricate.
    for word in ("personnel", "past performance", "certifications", "capabilities"):
        assert word in low


def test_with_grounding_appends_rule_after_base():
    out = with_grounding("You are an agent.")
    assert out.startswith("You are an agent.")
    assert out.endswith(GROUNDING_RULE)
    assert GROUNDING_RULE in out


def test_with_grounding_strips_trailing_whitespace_before_appending():
    assert with_grounding("hello   \n\n") == "hello\n\n" + GROUNDING_RULE


def test_with_grounding_handles_empty_and_none():
    assert with_grounding("") == "\n\n" + GROUNDING_RULE
    assert with_grounding(None).endswith(GROUNDING_RULE)  # type: ignore[arg-type]


def test_with_grounding_is_additive_not_destructive():
    base = "Persona-specific instructions that must survive."
    assert base in with_grounding(base)
