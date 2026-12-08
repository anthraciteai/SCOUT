import { empty, spinner } from "../ui";
import { useMaster } from "./master/useMaster";
import TopicListAside from "./master/TopicListAside";
import DocumentPane from "./master/DocumentPane";
import ModelTable from "./master/ModelTable";

export default function Master() {
  const ms = useMaster();
  const { selId, state, examine } = ms;

  return (
    <div className="flex gap-3" style={{ alignItems: "stretch", minHeight: "calc(100vh - 100px)" }}>
      <TopicListAside m={ms} />

      {!selId ? (
        <div className={empty} style={{ flex: 1 }}>
          Pick a topic — PDF on the left, every model column on the right.
        </div>
      ) : !state || !examine ? (
        <div className={spinner} style={{ flex: 1 }}>
          Loading topic…
        </div>
      ) : (
        <>
          <DocumentPane m={ms} />
          <ModelTable ms={ms} />
        </>
      )}
    </div>
  );
}
