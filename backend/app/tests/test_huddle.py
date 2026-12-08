"""Writer huddle: prompt assembly + the anti-fabrication result normalizer."""
from app.huddle import build_huddle_prompt, normalize_huddle_result

ROSTER = [
    {"user_id": "dana", "display_name": "Dana Lee", "skills": ["RF", "SDR"]},
    {"user_id": "sam", "display_name": "Sam Ortiz", "skills": ["ML"]},
]


def test_leverage_drops_people_not_on_roster():
    data = {
        "leverage": [
            {"person": "Dana Lee", "user_id": "dana", "note": "RF lead"},
            {"person": "Ghost McFake", "user_id": "ghost", "note": "invented"},
        ]
    }
    out = normalize_huddle_result(data, ROSTER)
    people = [l["person"] for l in out["leverage"]]
    assert "Dana Lee" in people
    assert "Ghost McFake" not in people


def test_leverage_allows_first_name_match_against_display_name():
    out = normalize_huddle_result({"leverage": [{"person": "Sam", "user_id": ""}]}, ROSTER)
    assert len(out["leverage"]) == 1


def test_normalize_clamps_shape_and_types():
    out = normalize_huddle_result(
        {
            "mirror": 123,  # non-str coerced to str
            "ask_writer": ["a", "b", "c", "d", "e"],  # capped at 3
            "challenges": [{"c": i} for i in range(10)] + ["not-a-dict"],  # dicts only, cap 6
            "unaddressed_gaps": "not-a-list",  # wrong type -> []
        },
        ROSTER,
    )
    assert isinstance(out["mirror"], str) and out["mirror"] == "123"
    assert len(out["ask_writer"]) == 3
    assert len(out["challenges"]) == 6
    assert out["unaddressed_gaps"] == []
    assert out["raw_keys"] == sorted(["mirror", "ask_writer", "challenges", "unaddressed_gaps"])


def test_build_prompt_first_pitch():
    p = build_huddle_prompt(
        solicitation_type="sbir",
        topic_ctx="TARGET TOPIC: edge autonomy",
        pitch="We put inference on the companion computer.",
        me_text="Jetson Orin experience",
        roster=ROSTER,
        flint=None,
    )
    assert "WRITER PITCH" in p
    assert "Respond to this first pitch" in p
    assert "Dana Lee" in p  # roster names are available to cite
    assert "SBIR" in p


def test_build_prompt_followup_branch():
    p = build_huddle_prompt(
        solicitation_type="sbir",
        topic_ctx="T",
        pitch="plan",
        me_text="me",
        roster=ROSTER,
        flint=None,
        prior_ask="What is your Phase I plan?",
        writer_reply="Here is my Phase I plan.",
    )
    assert "WRITER FOLLOW-UP REPLY" in p
    assert "Here is my Phase I plan." in p


def test_build_prompt_merges_fit_gaps():
    p = build_huddle_prompt(
        solicitation_type="cso",
        topic_ctx="",
        pitch="",
        me_text="",
        roster=[],
        flint=None,
        fit_gaps=["formal verification of the safety case"],
    )
    assert "formal verification of the safety case" in p
