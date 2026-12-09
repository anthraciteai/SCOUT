export interface OllamaStatus {
  base_url: string;
  configured_model: string;
  fallback_model: string;
  available_models: string[];
  model_ready: boolean;
}
