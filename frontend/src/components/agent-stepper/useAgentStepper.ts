import { useEffect, useRef, useState } from "react";
import { AnalysisApi, CatalogApi, OrgApi } from "../../api";
import type { AgentResult, Topic } from "../../types";
import { topicMeta } from "../../lib/topicDisplay";
import {
  TEAM_VOICES,
  normalizeAgentResults,
  productHeadings,
  specFor,
  stripHtml,
  useProductVoices,
  type AgentName,
  type ContributeId,
  type SliceId,
} from "../agentWorkspace";

/** AgentStepper state + actions: per-agent run (and run-all: the company's
 * products, then the team voices), the selected voice + focused doc slice, and
 * the company/topic context it reads. */
export function useAgentStepper(topic: Topic, seed?: Record<string, AgentResult> | null) {
  const topicId = topic.topicId || topic.topicCode || "";
  const productVoices = useProductVoices().map((p) => p.name);
  const [results, setResults] = useState<Record<string, AgentResult>>(normalizeAgentResults(seed || {}));
  const [busy, setBusy] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AgentName>("Collier");
  const [focus, setFocus] = useState<SliceId | ContributeId | null>("objective");
  const [mission, setMission] = useState("");
  const [products, setProducts] = useState("");
  const [scoutPhrases, setScoutPhrases] = useState<string[]>([]);
  const docRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (seed && Object.keys(seed).length) setResults(normalizeAgentResults(seed));
  }, [topicId, seed]);

  const firstProduct = productVoices[0];
  useEffect(() => {
    if (firstProduct) setSelected((cur) => (cur === "Collier" ? firstProduct : cur));
  }, [firstProduct]);

  useEffect(() => {
    OrgApi.company()
      .then((c) => {
        setMission((c.mission || "").trim());
        setProducts((c.products || "").trim());
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!topicId) return;
    CatalogApi.topic(topicId)
      // Phrases come from a cached extract that occasionally carries raw HTML
      // fragments (e.g. a "<p>…</p>" keyword blob). Strip tags so the chips read
      // as plain text instead of showing literal markup.
      .then((t) => setScoutPhrases((t.phrases || []).map((p) => stripHtml(String(p))).filter(Boolean)))
      .catch(() => setScoutPhrases([]));
  }, [topicId]);

  const meta = { [topicId]: topicMeta(topic) };

  const docs: Record<SliceId, string> = {
    component: [topic.component, topic.command, topic.program].filter(Boolean).join(" · "),
    objective: stripHtml(String(topic.objective || topic.topicObjective || "")),
    description: stripHtml(String(topic.description || topic.topicDescription || "")),
    keywords: stripHtml(String(topic.keywords || "")),
    scout_tags: scoutPhrases.join(" · "),
    company_mission: mission,
    products: products,
    me: "Flint / Hewer / Collier read users/{you}/me.md — the ME resume, not the company brochure.",
  };

  function scrollSlice(id: SliceId) {
    setFocus(id);
    const el = docRef.current?.querySelector(`[data-slice="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function runOne(name: string, acc?: Record<string, AgentResult>) {
    const prior = acc || results;
    setBusy(name);
    setError("");
    setSelected(name as AgentName);
    try {
      const context = Object.keys(prior).length > 0 ? JSON.stringify(prior).slice(0, 6000) : undefined;
      const resp = await AnalysisApi.runAgent(topicId, name, meta, context, Boolean(prior[name]));
      const next = { ...prior, [name]: resp.result };
      setResults(next);
      return next;
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: string } }; message?: string };
      setError(err?.response?.data?.detail || err.message || `${name} failed`);
      return prior;
    } finally {
      setBusy(null);
    }
  }

  async function runAll() {
    setRunningAll(true);
    setResults({});
    let acc: Record<string, AgentResult> = {};
    for (const name of [...productVoices, ...TEAM_VOICES]) {
      acc = await runOne(name, acc);
    }
    setRunningAll(false);
  }

  const headings = productHeadings(products);
  const data = results[selected];
  const running = busy === selected;
  const spec = specFor(selected);

  return {
    topicId, results, busy, runningAll, chatOpen, setChatOpen, error,
    selected, setSelected, focus, setFocus, scoutPhrases, docRef,
    meta, docs, headings, data, running, spec, productVoices,
    scrollSlice, runOne, runAll,
  };
}

export type AgentStepperState = ReturnType<typeof useAgentStepper>;
