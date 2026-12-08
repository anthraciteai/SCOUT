"""Feature flags on Settings."""
from app.config import Settings


def test_llm_self_ground_defaults_off():
    # Self-grounding-when-unsure is a TODO; it must stay OFF until evaluated so
    # default behavior and token spend are unchanged.
    assert Settings().llm_self_ground is False


def test_llm_self_ground_can_be_enabled_explicitly():
    assert Settings(llm_self_ground=True).llm_self_ground is True
