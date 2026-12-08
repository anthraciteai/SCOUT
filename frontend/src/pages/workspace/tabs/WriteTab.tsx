import HuddlePanel from "./HuddlePanel";
import DeficiencyWorkbench from "./DeficiencyWorkbench";
import DraftPanel from "./DraftPanel";
import type { WsIntel } from "../useIntel";
import type { WsDraft } from "../useDraft";

export default function WriteTab({ intel, draft }: { intel: WsIntel; draft: WsDraft }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <HuddlePanel draft={draft} />
      <DeficiencyWorkbench intel={intel} draft={draft} />
      <DraftPanel draft={draft} />
    </div>
  );
}
