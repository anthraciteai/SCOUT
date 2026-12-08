import { btn, card } from "../../ui";
import type { OrgState } from "./useOrg";

export default function MissionCard({ o }: { o: OrgState }) {
  const { mission, setMission, saveMission } = o;
  return (
    <div className={card}>
      <h2 style={{ marginTop: 0 }}>Mission</h2>
      <textarea rows={5} value={mission} onChange={(e) => setMission(e.target.value)} />
      <div style={{ marginTop: 8 }}>
        <button className={btn({ variant: 'ghost' })} onClick={saveMission}>
          Save mission
        </button>
      </div>
    </div>
  );
}
