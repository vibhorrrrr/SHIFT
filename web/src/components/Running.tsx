import { AnimatePresence, motion } from "motion/react";
import { useMemo, useRef } from "react";
import type { Job } from "../api";
import { cx, ease } from "./ui";

const STAGES = [
  ["profile", "Profile the specimen"],
  ["baseline", "Score the untouched evaluation set"],
  ["sensitivity", "Permute each feature in turn"],
  ["scenarios", "Apply stress scenarios and re-score"],
  ["analysis", "Subgroups, shift tests, calibration"],
  ["report", "Rank failures and write the report"],
] as const;

/** Live recording: the trace advances with real progress; its jitter grows as scenarios run. */
function LiveTrace({ p }: { p: number }) {
  const path = useMemo(() => {
    const out: string[] = [];
    for (let x = 0; x <= 600; x += 3) {
      const t = x / 600;
      const amp = 4 + (t > 0.45 ? (t - 0.45) * 60 : 0);
      out.push(`${x},${(60 + Math.sin(x / 7) * amp * Math.sin(x / 31) + Math.sin(x / 2.3) * amp * 0.35).toFixed(1)}`);
    }
    return `M${out.join(" L")}`;
  }, []);
  return (
    <div className="graph relative overflow-hidden border border-ink">
      <svg viewBox="0 0 600 120" className="block h-32 w-full sm:h-40" preserveAspectRatio="none" aria-hidden>
        <defs><clipPath id="live-reveal"><motion.rect x="0" y="0" height="120" initial={{ width: 12 }} animate={{ width: Math.max(0.02, p) * 600 }} transition={{ duration: 0.8, ease }} /></clipPath></defs>
        <path d={path} fill="none" stroke="var(--color-ink)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" clipPath="url(#live-reveal)" />
      </svg>
      <motion.div className="absolute inset-y-0 w-px bg-red" animate={{ left: `${Math.max(0.02, p) * 100}%` }} transition={{ duration: 0.8, ease }}>
        <span className="absolute -left-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-red" />
      </motion.div>
    </div>
  );
}

export default function Running({ job, title }: { job: Job | null; title: string }) {
  const p = job?.progress ?? 0;
  const current = STAGES.findIndex(([k]) => k === job?.stage);
  const stamps = useRef<Record<string, number>>({});
  STAGES.forEach(([k], i) => { if ((current > i || job?.status === "done") && stamps.current[k] == null) stamps.current[k] = job?.elapsed ?? 0; });
  return (
    <div className="wrap !max-w-[1200px] py-10 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink pb-3">
        <div>
          <p className="smallcaps flex items-center gap-2 text-red"><span className="size-1.5 animate-pulse rounded-full bg-red" />Experiment in progress</p>
          <h1 className="serif mt-2 text-3xl leading-tight text-ink sm:text-5xl">{title}</h1>
        </div>
        <div className="text-right"><div className="num text-4xl text-ink sm:text-5xl">{Math.round(p * 100)}<span className="text-xl text-graphite">%</span></div><div className="num text-xs text-graphite">{(job?.elapsed ?? 0).toFixed(1)} s</div></div>
      </div>

      <figure className="mt-8">
        <LiveTrace p={p} />
        <div className="relative mt-1 h-3">
          {Array.from({ length: 21 }).map((_, i) => <span key={i} className={cx("absolute top-0 w-px bg-ink", i % 5 ? "h-1.5" : "h-3")} style={{ left: `${i * 5}%` }} />)}
        </div>
        <figcaption className="mt-2 h-4 overflow-hidden text-xs text-graphite">
          <AnimatePresence mode="wait">
            <motion.span key={job?.detail} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.2 }} className="num block truncate">
              <span className="font-semibold text-ink">Now:</span> {job?.detail ?? "starting"}
            </motion.span>
          </AnimatePresence>
        </figcaption>
      </figure>

      <ol className="mt-10 border-t border-rule">
        {STAGES.map(([k, name], i) => {
          const done = current > i || job?.status === "done";
          const active = current === i;
          return (
            <motion.li key={k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.05 }} className="flex items-baseline gap-4 border-b border-rule py-3">
              <span className={cx("num w-6 shrink-0 text-xs", active ? "text-red" : "text-graphite")}>{String(i + 1).padStart(2, "0")}</span>
              <span className={cx("serif-text min-w-0 flex-1 text-[17px]", done ? "text-graphite line-through decoration-ink/40" : active ? "text-ink" : "text-graphite/70")}>{name}</span>
              <span className="num shrink-0 text-xs text-graphite">{done ? `${stamps.current[k]?.toFixed(1)} s` : active ? <span className="text-red">running</span> : "—"}</span>
            </motion.li>);
        })}
      </ol>
      {job?.status === "error" && <p className="mt-6 border-l-2 border-red pl-3 text-sm text-red">{job.error}</p>}
    </div>
  );
}
