"""Regression tests for the cheap inbox ranker's pure helpers.

These guard the scoring math and text handling that the whole inbox depends
on. No network / LLM / DB — just deterministic functions.
"""
from app import matcher


def test_strip_html_removes_tags():
    assert matcher._strip_html("<p>hello <b>world</b></p>").strip() == "hello  world".strip()
    assert matcher._strip_html("") == ""
    assert matcher._strip_html(None) == ""  # tolerant of None


def test_tokens_lowercases_and_drops_stopwords_and_short():
    toks = matcher._tokens("The Autonomous DRONE navigates to a base")
    assert "autonomous" in toks
    assert "drone" in toks
    assert "navigates" in toks
    # stopwords removed
    assert "the" not in toks
    assert "to" not in toks
    # every surviving token is >= 3 chars and lowercase
    assert all(len(t) >= 3 and t == t.lower() for t in toks)


def test_tokens_excludes_pure_digits():
    assert "2024" not in matcher._tokens("built 2024 systems")


def test_uniq_dedupes_case_insensitively_and_honors_limit():
    assert matcher._uniq(["AI", "ai", "ML", "ml", "ML"]) == ["AI", "ML"]
    assert matcher._uniq(["AI", "ML", "RF"], limit=2) == ["AI", "ML"]
    assert matcher._uniq(["", "  ", "AI"]) == ["AI"]


def test_contains_uses_word_boundary_for_single_words():
    assert matcher._contains("edge autonomy systems", "autonomy") is True
    assert matcher._contains("autonomyx", "autonomy") is False
    # too short to match
    assert matcher._contains("an ai tool", "ai") is False


def test_contains_substring_for_phrases_and_hyphens():
    assert matcher._contains("real-time control loop", "real-time") is True
    assert matcher._contains("computer vision pipeline", "computer vision") is True
    assert matcher._contains("vision only", "computer vision") is False


def test_topic_blob_joins_title_and_body_fields():
    title, blob = matcher._topic_blob(
        {
            "topicTitle": "Edge Autonomy",
            "topicCode": "AF251-001",
            "objective": "<p>navigate contested airspace</p>",
            "keywords": "drone, swarm",
        }
    )
    assert "Edge Autonomy" in title
    assert "AF251-001" in title
    assert "navigate contested airspace" in blob
    assert "drone" in blob
    assert "<p>" not in blob  # html stripped


def test_score_topic_returns_zero_with_no_profile_terms():
    score, reasons = matcher.score_topic({"topicTitle": "Anything"}, {})
    assert score == 0.0
    assert reasons == []


def test_score_topic_is_bounded_and_rewards_title_hits():
    topic = {
        "topicTitle": "Autonomous Drone Swarm",
        "objective": "autonomy and navigation for swarms",
    }
    profile = {"keywords": ["autonomy", "drone", "swarm"], "skills": [], "domains": []}
    score, reasons = matcher.score_topic(topic, profile)
    assert 0.0 <= score <= 100.0
    assert score > 0.0
    assert any("Title mentions" in r for r in reasons)


def test_topics_for_reasons_keeps_the_scores_that_look_like_matches():
    scored = [
        {"topic_id": "low", "score": 4},
        {"topic_id": "mid", "score": 9.6},
        {"topic_id": "top", "score": 21.6},
        {"topic_id": "edge", "score": 8},
        {"topic_id": "under", "score": 7.9},
    ]
    ids = [item["topic_id"] for item in matcher.topics_for_reasons(scored)]
    assert ids == ["top", "mid", "edge"]


def test_topics_for_reasons_caps_the_gpu_pass():
    scored = [{"topic_id": str(i), "score": 50 - i} for i in range(20)]
    assert len(matcher.topics_for_reasons(scored)) == matcher.REASON_LIMIT


def test_parse_match_reason_keeps_a_real_sentence_and_verdict():
    raw = '{"reason": "Vein already does fleet C2, and this topic asks for a common operating picture.", "verdict": "worth a look"}'
    text = matcher.parse_match_reason(raw)
    assert "Vein already does fleet C2" in text
    assert text.endswith("Verdict: worth a look.")


def test_parse_match_reason_reads_explanation_and_trailing_verdict():
    raw = (
        '{\n  "explanation": "Edge work lines up with the network topic, '
        'but tactical resilience is not in the profile, so this is a stretch."\n}\n'
        "Verdict: stretch"
    )
    text = matcher.parse_match_reason(raw)
    assert "Edge work lines up" in text
    assert text.endswith("Verdict: stretch.")


def test_parse_match_reason_unwraps_fenced_match_reason():
    raw = """```json
{ "match_reason": "Edge software and Docker line up with tactical edge networks, though tactical resilience is not explicit.", "verdict": "Verdict: worth a look" }
```"""
    text = matcher.parse_match_reason(raw)
    assert text.startswith("Edge software and Docker")
    assert text.endswith("Verdict: worth a look.")
    assert "```" not in text


def test_parse_match_reason_accepts_plain_sentences():
    raw = (
        "Jetson edge AI lines up with the tactical network objective, "
        "but the topic is really a private 5G stack.\nVerdict: stretch."
    )
    text = matcher.parse_match_reason(raw)
    assert "Jetson edge AI" in text
    assert text.endswith("Verdict: stretch.")


def test_parse_match_reason_rejects_empty_and_stubs():
    assert matcher.parse_match_reason("") == ""
    assert matcher.parse_match_reason("{}") == ""
    assert matcher.parse_match_reason('{"reason": "too short"}') == ""
    assert matcher.parse_match_reason("not json") == ""


def test_score_topic_no_overlap_scores_zero():
    topic = {"topicTitle": "Hypersonic Materials", "objective": "thermal protection"}
    profile = {"keywords": ["payroll", "accounting"], "skills": [], "domains": []}
    score, reasons = matcher.score_topic(topic, profile)
    assert score == 0.0
    assert reasons == []
