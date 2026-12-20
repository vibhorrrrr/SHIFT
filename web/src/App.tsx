import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { getMeta, runStream, type Job, type Meta } from "./api";
import Running from "./components/Running";
import Setup, { type RunRequest } from "./components/Setup";
import { ease } from "./components/ui";

const Results = lazy(() => import("./components/Results"));

type View = "setup" | "running" | "results";

function Logo() {
  return (
    <span className="flex items-baseline gap-2">
      <span className="serif text-2xl leading-none tracking-[-0.02em] text-ink">Shift</span>
      <span className="hidden text-xs italic text-graphite sm:inline">· a laboratory for model robustness</span>
    </span>
  );
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [view, setView] = useState<View>("setup");
  const [job, setJob] = useState<Job | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => { getMeta().then(setMeta).catch((e) => setError(`Cannot reach the SHIFT API: ${e.message}`)); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = async ({ form, title }: RunRequest) => {
    setError(null); setTitle(title); setView("running"); window.scrollTo({ top: 0, behavior: "smooth" });
    const state: Job = { id: "", status: "running", stage: "profile", progress: 0, detail: "Uploading", error: null, result: null, elapsed: 0 };
    setJob(state);
    try {
      await runStream(form, (e) => {
        if (e.type === "progress") Object.assign(state, { stage: e.stage, progress: e.progress, detail: e.detail, elapsed: e.elapsed });
        else if (e.type === "heartbeat") state.elapsed = e.elapsed;
        else if (e.type === "result") Object.assign(state, { status: "done", stage: "done", progress: 1, detail: "Complete", result: e.report, elapsed: e.elapsed });
        else if (e.type === "error") Object.assign(state, { status: "error", error: e.error });
        setJob({ ...state });
      });
      if (state.status === "done") timer.current = window.setTimeout(() => { setView("results"); window.scrollTo({ top: 0 }); }, 700);
      else if (state.status !== "error") throw new Error("The run ended without a report.");
    } catch (e) { setError((e as Error).message); setView("setup"); }
  };

  return (
    <div className="paper min-h-dvh">
      <header className="mx-auto max-w-6xl px-4 pt-5 sm:px-8">
        <div className="flex items-center justify-between gap-4 pb-3">
          <button onClick={() => setView("setup")} aria-label="SHIFT home"><Logo /></button>
          <nav className="flex items-center gap-5 text-xs text-graphite">
            <span className="hidden items-center gap-1.5 sm:inline-flex"><span className={`size-1.5 rounded-full ${meta ? "bg-moss" : "bg-red"}`} />{meta ? (meta.hosted ? "hosted demo" : "running locally") : "engine offline"}</span>
            <a href="https://github.com/vibhorrrrr/SHIFT" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink underline-offset-4 hover:underline">Source<ArrowUpRight className="size-3.5" /></a>
          </nav>
        </div>
        <div className="rule-double" />
        <div className="num flex justify-between py-1 text-[10px] uppercase tracking-[0.14em] text-graphite"><span>Vol. 1 · Distribution shift</span><span>{new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</span></div>
        <div className="border-t border-ink" />
      </header>
      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto mt-4 max-w-6xl px-4 sm:px-6">
            <div role="alert" className="border-l-2 border-red bg-red-2/30 px-4 py-3 text-sm text-red">{error}</div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        <motion.main key={view} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.45, ease }}>
          {view === "setup" && meta && <Setup meta={meta} onRun={run} />}
          {view === "setup" && !meta && !error && <p className="serif-text mx-auto mt-32 max-w-3xl px-4 text-center italic text-graphite">Preparing the laboratory…</p>}
          {view === "running" && <Running job={job} title={title} />}
          {view === "results" && job?.result && <Suspense fallback={<p className="serif-text mt-24 text-center italic text-graphite">Typesetting the report…</p>}><Results r={job.result} title={title} onReset={() => { setView("setup"); setJob(null); }} /></Suspense>}
        </motion.main>
      </AnimatePresence>
      <footer className="mx-auto max-w-6xl px-4 pb-10 sm:px-8">
        <div className="rule-double" />
        <p className="mt-3 text-xs leading-relaxed text-graphite">SHIFT is open source and uses no external AI services. {meta?.hosted ? <>This is a hosted demo: uploads are processed in memory and not stored. For private data, <a className="text-ink underline underline-offset-4" href="https://github.com/vibhorrrrr/SHIFT#quick-start">run it locally</a>.</> : "Running locally: no data leaves this machine."}</p>
      </footer>
    </div>
  );
}
