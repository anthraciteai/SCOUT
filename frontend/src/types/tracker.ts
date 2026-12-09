export interface TrackedTopic {
  id: number;
  topic_id: string;
  topic_code?: string;
  title?: string;
  component?: string;
  program?: string;
  status: string;
  topic_status?: string;
  notes: string;
  outcome?: string;
  created_at: string;
  updated_at: string;
}

export interface Proposal {
  id: number;
  title: string;
  content: string;
  topic_id?: string;
  topic_code?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Debrief {
  id: number;
  topic_id?: string;
  proposal_id?: number;
  title: string;
  filename?: string;
  extracted_text: string;
  analysis?: string;
  created_at: string;
}
