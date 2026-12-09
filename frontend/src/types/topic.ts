export interface Topic {
  topicId: string;
  topicCode?: string;
  finalTopicCode?: string;
  topicTitle?: string;
  title?: string;
  topicStatus?: string;
  component?: string;
  command?: string;
  program?: string;
  solicitationTitle?: string;
  solicitationNumber?: string;
  releaseNumber?: number | string;
  cycleName?: string;
  topicQuestionCount?: number;
  noOfPublishedQuestions?: number;
  objective?: string;
  description?: string;
  // epoch-ms date fields (present on search summaries)
  topicPreReleaseStartDate?: number;
  topicPreReleaseEndDate?: number;
  topicStartDate?: number;
  topicEndDate?: number;
  topicQAStartDate?: number;
  topicQAEndDate?: number;
  keywords?: string;
  [key: string]: unknown;
}

export interface SearchResponse {
  total: number;
  data: Topic[];
}

export interface CatalogPassInfo {
  pages?: number;
  listed?: number;
  new_topics?: number;
  reused?: number;
  enriched?: number;
  newest_open_ms?: number | null;
  embed_model?: string;
  created_at?: string;
  open_count?: number;
}

export interface CatalogTopic {
  topic_id: string;
  topic_code?: string | null;
  title?: string | null;
  component?: string | null;
  program?: string | null;
  topic_status?: string | null;
  solicitation_title?: string | null;
  phrases: string[];
  kinds?: Record<string, string>;
  source?: string;
  dsip_keywords?: string;
  has_embedding?: boolean;
  enriched?: boolean;
  open_ms?: number | null;
  close_ms?: number | null;
  prerelease_ms?: number | null;
  indexed_at?: string;
  topic?: Topic & Record<string, unknown>;
}
