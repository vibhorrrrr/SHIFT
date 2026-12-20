import { AnimatePresence, motion } from "motion/react";
import { Code2 } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { getMeta, runStream, type Job, type Meta } from "./api";
import Running from "./components/Running";
import Setup, { type RunRequest } from "./components/Setup";
import { ease } from "./components/ui";

const Results = lazy(() => import("./components/Results"));

type View = "setup" | "running" | "results";

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="8" fill="#16191e" stroke="#2a2f37" />
        <path d="M6 21 L12 21 L15 9 L19 25 L22 15 L26 15" fill="none" stroke="#c8f560" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span className="text-[15px] font-semibold tracking-[0.18em] text-snow">SHIFT</span>
    </div>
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
    <div className="backdrop min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
          <button onClick={() => setView("setup")} aria-label="SHIFT home"><Logo /></button>
          <div className="flex items-center gap-4 text-xs text-fog">
            <span className="hidden items-center gap-2 sm:inline-flex"><span className={`size-1.5 rounded-full ${meta ? "bg-calm" : "bg-fail"}`} />{meta ? (meta.hosted ? "Engine online · hosted demo" : "Engine online · local") : "Engine offline"}</span>
            <a href="https://github.com/vibhorrrrr/SHIFT" target="_blank" rel="noreferrer" className="hover:text-snow" aria-label="Source on GitHub"><Code2 className="size-4" /></a>
          </div>
        </div>
      </header>
      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto mt-4 max-w-6xl px-4 sm:px-6">
            <div role="alert" className="rounded-xl border border-fail/30 bg-fail/5 px-4 py-3 text-sm text-fail">{error}</div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        <motion.main key={view} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(6px)" }} transition={{ duration: 0.45, ease }}>
          {view === "setup" && meta && <Setup meta={meta} onRun={run} />}
          {view === "setup" && !meta && !error && <div className="mx-auto mt-32 h-40 max-w-3xl rounded-2xl shimmer" />}
          {view === "running" && <Running job={job} title={title} />}
          {view === "results" && job?.result && <Suspense fallback={<div className="mx-auto mt-24 h-40 max-w-5xl rounded-2xl shimmer" />}><Results r={job.result} title={title} onReset={() => { setView("setup"); setJob(null); }} /></Suspense>}
        </motion.main>
      </AnimatePresence>
      <footer className="border-t border-line/70 px-6 py-8 text-center text-xs text-fog">SHIFT · open-source model stress testing · {meta?.hosted ? <>hosted demo: uploads are processed in memory and not stored. For private data, <a className="text-mist underline-offset-4 hover:underline" href="https://github.com/vibhorrrrr/SHIFT#quick-start">run it locally</a>.</> : "running locally: no data leaves this machine"}</footer>
    </div>
  );
}
