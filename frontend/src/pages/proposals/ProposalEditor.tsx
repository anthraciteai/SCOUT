import { btn, card, grow, row } from "../../ui";
import TopicPicker from "../../components/TopicPicker";
import type { ProposalsState } from "./useProposals";

export default function ProposalEditor({ p }: { p: ProposalsState }) {
  return (
    <div className={card}>
      <div className={row}>
        <input
          className={grow}
          value={p.title}
          onChange={(e) => p.setTitle(e.target.value)}
          placeholder="Proposal title"
        />
        <select value={p.status} onChange={(e) => p.setStatus(e.target.value)}>
          <option value="draft">draft</option>
          <option value="submitted">submitted</option>
          <option value="awarded">awarded</option>
          <option value="not_selected">not selected</option>
        </select>
      </div>
      <div style={{ marginTop: 8 }}>
        <TopicPicker
          value={p.topicId}
          onChange={(sel) => {
            p.setTopicId(sel.topic_id);
            p.setTopicCode(sel.topic_code || "");
          }}
        />
      </div>
      <textarea
        style={{ marginTop: 8 }}
        rows={16}
        value={p.content}
        onChange={(e) => p.setContent(e.target.value)}
        placeholder="Write your proposal here…"
      />
      <div className={row} style={{ marginTop: 10 }}>
        <button className={btn()} onClick={p.save}>Save</button>
        <input
          className={grow}
          value={p.focus}
          onChange={(e) => p.setFocus(e.target.value)}
          placeholder="Feedback focus (optional): technical approach, commercialization…"
        />
        <button className={btn({ variant: 'ghost' })} onClick={p.liveFeedback} disabled={p.streaming || !p.content}>
          Live feedback
        </button>
        <button className={btn({ variant: 'ghost' })} onClick={p.fullReview} disabled={p.streaming}>
          Full review
        </button>
        <button className={btn({ variant: 'ghost' })} onClick={p.whoToAdd} disabled={p.teamLoading}>
          {p.teamLoading ? "Thinking…" : "Who to add"}
        </button>
        {p.streaming && (
          <button className={btn({ variant: 'danger' })} onClick={p.stop}>
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
