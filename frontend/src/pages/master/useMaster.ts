import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MasterApi,
  TopicIntelApi,
  TopicsApi,
  type CurationKind,
  type CurationKindState,
  type CurationListItem,
  type CurationTopicState,
  type TopicText,
} from "../../api";
import { useToast } from "../../toast";
import {
  colKey,
  isAvailable,
  payloadsEqual,
  workingPayload,
  type DocCache,
  type SrcTab,
} from "./helpers";

/** All Master state + actions: topic list, per-topic curation load (session
 * cached), draft editing, and the generate/save/mark-ok/publish runner. */
export function useMaster() {
  const toast = useToast();
  const [list, setList] = useState<CurationListItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [q, setQ] = useState("");
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [selId, setSelId] = useState("");
  const [state, setState] = useState<CurationTopicState | null>(null);
  const [kind, setKind] = useState<CurationKind>("objectives");
  const [srcTab, setSrcTab] = useState<SrcTab>("pdf");
  const [ocr, setOcr] = useState<TopicText | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [questions, setQuestions] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Record<string, any>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const docCache = useRef<DocCache>({ ocr: new Map(), qa: new Map(), curation: new Map() });

  const refreshList = useCallback(async () => {
    setLoadingList(true);
    try {
      const d = await MasterApi.list();
      setList(d.topics);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    refreshList();
  }, [refreshList]);

  const initDrafts = useCallback((examine: CurationKindState) => {
    const next: Record<string, Record<string, any>> = {};
    for (const m of examine.models || []) {
      if (!isAvailable(m) && !m.is_manual) continue;
      next[colKey(m)] = workingPayload(m);
    }
    setDrafts(next);
    setEditing(null);
    setFeedbackFor(null);
    setFeedback("");
  }, []);

  const loadTopic = useCallback(
    async (id: string) => {
      setSelId(id);
      const cache = docCache.current;

      // Instant paint from session cache when flipping back to a topic.
      const cachedState = cache.curation.get(id);
      const cachedOcr = cache.ocr.get(id);
      const cachedQa = cache.qa.get(id);
      if (cachedState) {
        setState(cachedState);
        initDrafts(cachedState.kinds[kind]);
      } else {
        setState(null);
      }
      setOcr(cachedOcr || null);
      setQuestions(cachedQa || []);

      try {
        const s = await MasterApi.get(id);
        cache.curation.set(id, s);
        setState(s);
        initDrafts(s.kinds[kind]);
      } catch (e: any) {
        if (!cachedState) toast(e?.response?.data?.detail || e?.message || "Load failed", "error");
      }

      if (!cachedOcr) {
        TopicIntelApi.text(id)
          .then((t) => {
            cache.ocr.set(id, t);
            setOcr(t);
          })
          .catch(() => setOcr(null));
      }
      if (!cachedQa) {
        TopicsApi.questions(id)
          .then((d: any) => {
            const list = Array.isArray(d) ? d : d?.questions || [];
            cache.qa.set(id, list);
            setQuestions(list);
          })
          .catch(() => setQuestions([]));
      }
    },
    [kind, initDrafts, toast],
  );

  function switchKind(k: CurationKind) {
    setKind(k);
    if (state) initDrafts(state.kinds[k]);
  }

  const examine = state?.kinds[kind] || null;
  const columns = useMemo(() => {
    if (!examine) return [] as CurationKindState[];
    if (kind === "ocr") {
      // OCR is model-agnostic: one editable column + live.
      const base = examine.models?.[0] || examine;
      return [{ ...base, model: "ocr", available: true, is_manual: false }];
    }
    return (examine.models || []).filter((m) => isAvailable(m) || m.is_manual);
  }, [examine, kind]);

  const livePayload = examine?.live || null;
  const liveMatches = (m: CurationKindState) =>
    !!(livePayload && m.published && payloadsEqual(m.published, livePayload));

  async function applyExamine(next: CurationKindState) {
    setState((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, kinds: { ...prev.kinds, [kind]: next } };
      if (selId) docCache.current.curation.set(selId, updated);
      return updated;
    });
    initDrafts(next);
    await refreshList();
  }

  async function run(label: string, fn: () => Promise<CurationKindState>) {
    setBusy(label);
    try {
      const next = await fn();
      await applyExamine(next);
      toast(label === "Generate" ? "Regenerated (this model only)" : `${label} ok`);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || `${label} failed`, "error");
    } finally {
      setBusy("");
    }
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter((t) => {
      if (onlyEdited && !t.edited && !t.has_draft) return false;
      if (!needle) return true;
      return (t.topic_code || "").toLowerCase().includes(needle) || (t.title || "").toLowerCase().includes(needle);
    });
  }, [list, q, onlyEdited]);

  async function reloadOcr(force = false) {
    if (!selId) return;
    setOcrBusy(true);
    try {
      const t = await TopicIntelApi.text(selId, force);
      docCache.current.ocr.set(selId, t);
      setOcr(t);
    } catch (e: any) {
      toast(e?.response?.data?.detail || e?.message || "OCR failed", "error");
    } finally {
      setOcrBusy(false);
    }
  }

  return {
    list, loadingList, q, setQ, onlyEdited, setOnlyEdited, selId, state, kind,
    srcTab, setSrcTab, ocr, ocrBusy, questions, drafts, setDrafts, editing,
    setEditing, feedbackFor, setFeedbackFor, feedback, setFeedback, busy,
    showAdvanced, setShowAdvanced,
    loadTopic, switchKind, examine, columns, livePayload, liveMatches, run,
    filtered, reloadOcr,
  };
}

export type MasterState = ReturnType<typeof useMaster>;
