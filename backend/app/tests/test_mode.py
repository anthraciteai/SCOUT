"""Local vs cloud mode: provider and storage defaults, plus Bedrock message shape."""
from app.bedrock_client import strip_json_fence, to_converse
from app.config import Settings


def test_local_mode_uses_ollama_and_disk():
    settings = Settings(scout_mode="local", llm_provider="", storage_backend="", storage_endpoint="")
    assert settings.llm_provider_name == "ollama"
    assert settings.storage_backend_name == "disk"


def test_cloud_mode_uses_bedrock_and_s3():
    settings = Settings(scout_mode="cloud", llm_provider="", storage_backend="", storage_endpoint="")
    assert settings.llm_provider_name == "bedrock"
    assert settings.storage_backend_name == "s3"


def test_explicit_provider_and_backend_win():
    settings = Settings(scout_mode="cloud", llm_provider="ollama", storage_backend="disk")
    assert settings.llm_provider_name == "ollama"
    assert settings.storage_backend_name == "disk"


def test_seaweed_endpoint_selects_s3_in_local_mode():
    settings = Settings(
        scout_mode="local",
        storage_backend="",
        storage_endpoint="http://seaweedfs:8333",
    )
    assert settings.storage_backend_name == "s3"


def test_converse_merges_system_and_starts_with_user():
    system, turns = to_converse(
        [
            {"role": "system", "content": "You are SCOUT."},
            {"role": "assistant", "content": "Earlier note."},
            {"role": "user", "content": "Rank this topic."},
            {"role": "user", "content": "Be brief."},
        ],
        json_mode=True,
    )
    assert system[0]["text"] == "You are SCOUT."
    assert system[-1]["text"].startswith("Respond with a single JSON")
    assert turns[0]["role"] == "user"
    assert turns[-1]["role"] == "user"
    assert "Be brief." in turns[-1]["content"][0]["text"]


def test_strip_json_fence():
    assert strip_json_fence('```json\n{"go": true}\n```') == '{"go": true}'
