"""Guided-drafting coach: grounding wiring + pure normalizers / prompt builder.

Covers the deterministic (no-model) parts of the `/proposals/coach` endpoint:
the response normalizer, the bool coercion, and the RECOMMEND vs JUDGE prompt.
"""
from app.grounding import GROUNDING_RULE, with_grounding
from app.routers.proposals import (
    COACH_SYSTEM,
    PERSONAS,
    REVIEWER_SYSTEM,
    CoachRequest,
    _build_coach_prompt,
    _coach_bool,
    _normalize_coach,
)


# ---------------------------------------------------------------- grounding wiring
def test_reviewer_system_carries_grounding():
    assert GROUNDING_RULE in REVIEWER_SYSTEM


def test_every_persona_gets_grounding_at_call_time():
    assert set(PERSONAS) >= {"technical", "military", "researcher"}
    for spec in PERSONAS.values():
        assert spec["system"].strip()
        # Personas are grounded when streamed (with_grounding at call time).
        assert GROUNDING_RULE in with_grounding(spec["system"])


def test_program_director_persona_renamed():
    assert PERSONAS["military"]["label"] == "Program director (PM/TPOC)"


def test_coach_system_is_advisory_and_anti_invention():
    low = COACH_SYSTEM.lower()
    assert "advisory" in low
    assert "never invent" in low
    assert "is_true_gap" in low  # instructs honest-gap signaling


# ---------------------------------------------------------------- _coach_bool
def test_coach_bool_variants():
    assert _coach_bool(True) is True
    assert _coach_bool(False) is False
    assert _coach_bool("true") is True
    assert _coach_bool("Yes") is True
    assert _coach_bool("1") is True
    assert _coach_bool("no") is False
    assert _coach_bool("") is False
    assert _coach_bool(None) is False
    assert _coach_bool(None, default=True) is True


# ---------------------------------------------------------------- _normalize_coach
def test_normalize_coach_coerces_and_strips():
    out = _normalize_coach(
        {
            "sufficient": "true",
            "verdict": "  ok  ",
            "missing": "one thing",
            "suggestion": " text ",
            "grounded": "yes",
            "is_true_gap": "no",
            "confidence": "0.7",
        }
    )
    assert out == {
        "sufficient": True,
        "verdict": "ok",
        "missing": ["one thing"],
        "suggestion": "text",
        "grounded": True,
        "is_true_gap": False,
        "confidence": 0.7,
    }


def test_normalize_coach_confidence_clamped_and_defaulted():
    assert _normalize_coach({"confidence": 5})["confidence"] == 1.0
    assert _normalize_coach({"confidence": -2})["confidence"] == 0.0
    assert _normalize_coach({"confidence": "bad"})["confidence"] == 0.0


def test_normalize_coach_empty_payload_has_safe_defaults():
    out = _normalize_coach({})
    assert out["sufficient"] is False
    assert out["missing"] == []
    assert out["suggestion"] == ""
    assert out["confidence"] == 0.0


def test_normalize_coach_missing_list_trimmed_and_capped():
    out = _normalize_coach({"missing": ["a", "  ", "b"] + [f"x{i}" for i in range(10)]})
    assert "" not in out["missing"]
    assert "a" in out["missing"] and "b" in out["missing"]
    assert len(out["missing"]) <= 6


# ---------------------------------------------------------------- _build_coach_prompt
def _req(**kw) -> CoachRequest:
    base = dict(need="Edge inference on a companion computer", status="partial")
    base.update(kw)
    return CoachRequest(**base)


def test_prompt_recommend_mode_when_no_answer():
    p = _build_coach_prompt(_req(), me_text="I ran Jetson Orin.", roster=[], topic_ctx="TOPIC CONTEXT")
    assert "MODE: RECOMMEND" in p
    assert "Jetson Orin" in p
    assert "TOPIC CONTEXT" in p
    assert "Edge inference on a companion computer" in p


def test_prompt_judge_mode_when_answer_present():
    p = _build_coach_prompt(_req(user_answer="We will bench-test the RF link."), me_text="", roster=[], topic_ctx="")
    assert "MODE: JUDGE_AND_IMPROVE" in p
    assert "We will bench-test the RF link." in p


def test_prompt_includes_roster_names_and_optional_fields():
    p = _build_coach_prompt(
        _req(matched_capability="On-device ML", evidence="Jetson deployments", vol2_section="3.2"),
        me_text="resume",
        roster=[{"display_name": "Dana Lee", "skills": ["RF", "SDR"]}],
        topic_ctx="",
    )
    assert "Dana Lee" in p
    assert "On-device ML" in p
    assert "Jetson deployments" in p
    assert "3.2" in p
