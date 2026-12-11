from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # DSIP
    dsip_base_url: str = "https://www.dodsbirsttr.mil/topics/api/public"
    dsip_user_agent: str = (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    )

    # local = Ollama + disk/Seaweed. cloud = Bedrock + S3 (and usually RDS/Cognito).
    # Explicit LLM_PROVIDER / STORAGE_BACKEND override the mode defaults.
    scout_mode: str = "local"  # local | cloud
    llm_provider: str = ""  # ollama | bedrock
    bedrock_region: str = ""
    bedrock_model_id: str = "amazon.nova-lite-v1:0"
    # Cheap model for light jobs (tagging, match reasons, summaries, profile
    # tags), e.g. amazon.nova-micro-v1:0. Empty = use BEDROCK_MODEL_ID.
    bedrock_light_model_id: str = ""
    bedrock_embed_model_id: str = "amazon.titan-embed-text-v2:0"
    aws_region: str = "us-east-1"

    # Ollama (local mode)
    ollama_base_url: str = "http://127.0.0.1:11434"
    # Local-mode chat model only (env: OLLAMA_MODEL). Cloud uses BEDROCK_MODEL_ID.
    # Swap freely: llama3.2:3b · qwen3.5:9b · llama3.1:8b · gpt-oss:20b — pull first.
    ollama_model: str = "qwen3.5:9b"
    ollama_fallback_model: str = "llama3.1:8b"
    ollama_embed_model: str = "nomic-embed-text"
    ollama_timeout: float = 600.0
    # gpt-oss:20b's own window is 128k, which does not fit a 12 GB card.
    # 4096 keeps the KV cache small enough for an RTX 4070; raise it on 16 GB+.
    ollama_num_ctx: int = 4096
    # Hard cap on generated tokens per LLM call. Prevents small models from
    # running away (never emitting a stop token) and blowing the timeout.
    # Normal agent outputs are a few hundred tokens; 2048 is ample headroom.
    ollama_num_predict: int = 2048
    # How many prompts may run on the model at once. 0 = auto:
    # 1 for Ollama (one 20B model fills a 12 GB GPU), 8 for Bedrock.
    # Everyone else waits in LLM_MAX_QUEUE instead of piling onto the GPU.
    llm_max_inflight: int = 0
    llm_max_queue: int = 32
    llm_queue_timeout: float = 600.0
    catalog_page_size: int = 50
    catalog_max_pages: int = 40
    catalog_enrich_per_pass: int = 150  # 0 = every open topic (LLM details pass)
    # Post-scan enrichment runs at most this often; manual catalog refresh ignores it.
    catalog_enrich_min_hours: float = 20.0

    # Storage
    database_url: str = "sqlite:////data/scout.db"
    data_dir: str = "/data"
    vault_dir: str = "/data/vault"

    # Org / auth (file vault + optional Keycloak / SeaweedFS)
    auth_disabled: bool = True
    auth_secret: str = "scout-dev-secret-change-me"
    default_company: str = "anthracite"
    # Who may curate the GLOBAL artifact store (MASTER UI). Comma-separated
    # user_ids. Empty + AUTH_DISABLED (dev) => everyone is an admin.
    scout_admins: str = ""
    # Founder/owner bootstrap users. These are auto-granted super_admin in
    # claims parsing as a safety net while Keycloak role wiring is maturing.
    scout_owner_ids: str = "keny,ken"
    # Council policy
    council_min_score: float = 20.0
    council_gate_enabled: bool = True
    # Spend guardrails for full council runs (0 disables). The per-user daily
    # cap is abuse protection; the real limit is the company's plan quota.
    council_daily_user_cap: int = 25
    council_daily_company_cap: int = 0
    # Plan for companies whose profile.json has no "plan" (starter | company | enterprise).
    scout_default_plan: str = "enterprise"
    # disk = local files. s3 = Seaweed when STORAGE_ENDPOINT is set, real AWS S3 when it is empty.
    storage_backend: str = ""  # disk | s3
    storage_endpoint: str = ""  # http://seaweed:8333 for Seaweed; empty for AWS S3
    storage_bucket: str = "scout"
    # Keycloak by default. Cognito (or any OIDC) sets AUTH_ISSUER + AUTH_JWKS_URL.
    keycloak_url: str = ""  # in-cluster, e.g. http://127.0.0.1:8081
    keycloak_public_url: str = ""
    keycloak_realm: str = "scout"
    keycloak_audience: str = "scout-frontend"
    auth_issuer: str = ""
    auth_jwks_url: str = ""
    # Keycloak Admin REST (deployment admin page: list/create realm users).
    # Uses the bootstrap admin on the master realm via the admin-cli client.
    keycloak_admin_user: str = ""
    keycloak_admin_password: str = ""
    keycloak_admin_client: str = "admin-cli"

    # Server
    cors_origins: str = "http://localhost:5173,http://localhost:8080"

    # Docling
    use_docling: bool = True

    # Feature flag (TODO — NOT yet implemented): when an agent is unsure
    # (low confidence), let it re-call itself re-grounded to the topic
    # goals/requirements before finalizing. Off until the current agent
    # workflow is evaluated, so default behavior and token spend are unchanged.
    llm_self_ground: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def scout_admin_list(self) -> list[str]:
        return [a.strip() for a in self.scout_admins.split(",") if a.strip()]

    @property
    def scout_owner_list(self) -> list[str]:
        return [a.strip() for a in self.scout_owner_ids.split(",") if a.strip()]

    @property
    def llm_provider_name(self) -> str:
        explicit = (self.llm_provider or "").strip().lower()
        if explicit in ("ollama", "bedrock"):
            return explicit
        return "bedrock" if (self.scout_mode or "").strip().lower() == "cloud" else "ollama"

    @property
    def storage_backend_name(self) -> str:
        explicit = (self.storage_backend or "").strip().lower()
        if explicit in ("disk", "s3"):
            return explicit
        if (self.storage_endpoint or "").strip():
            return "s3"
        if (self.scout_mode or "").strip().lower() == "cloud":
            return "s3"
        return "disk"

    @property
    def resolved_aws_region(self) -> str:
        return (self.bedrock_region or self.aws_region or "us-east-1").strip()

    @property
    def resolved_llm_inflight(self) -> int:
        if self.llm_max_inflight > 0:
            return self.llm_max_inflight
        return 8 if self.llm_provider_name == "bedrock" else 1


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
