import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import type { Job } from "../api";
import { cx, ease } from "./ui";

const STAGES = [
  ["profile", "Profile", "types, balance, leakage"],
  ["baseline", "Baseline", "untouched evaluation set"],
  ["sensitivity", "Sensitivity", "permute each feature"],
  ["scenarios", "Stress scenarios", "shift, corrupt, re-score"],
  ["analysis", "Analysis", "subgroups, shift tests, calibration"],
  ["report", "Report", "rank and assemble"],
] as const;

export default function Running({ job, title }: { job: Job | null; title: string }) {
  const p = job?.progress ?? 0;
  const current = STAGES.findIndex(([k]) => k === job?.stage);
  const R = 92, C = 2 * Math.PI * R;
  return (
    <div className="mx-auto grid min-h-[78dvh] max-w-5xl items-center gap-12 px-6 py-16 lg:grid-cols-[auto_1fr]">
      <div className="relative mx-auto size-64">
        <motion.div className="absolute inset-6 rounded-full bg-acid/10 blur-3xl" animate={{ opacity: [0.4, 0.8, 0.4] }} transition={{ duration: 2.4, repeat: Infinity }} />
        <svg viewBox="0 0 220 220" className="relative size-full -rotate-90">
          <circle cx="110" cy="110" r={R} fill="none" stroke="var(--color-line)" strokeWidth="6" />
          {Array.from({ length: 60 }).map((_, i) => (
            <line key={i} x1="110" y1="8" x2="110" y2={i % 5 ? 13 : 17} stroke="var(--color-line-2)" strokeWidth="1.5" transform={`rotate(${i * 6} 110 110)`} />
          ))}
          <motion.circle cx="110" cy="110" r={R} fill="none" stroke="url(#ring)" strokeWidth="6" strokeLinecap="round" strokeDasharray={C}
            animate={{ strokeDashoffset: C * (1 - p) }} transition={{ duration: 0.8, ease }} />
          <defs><linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="#5ee0b0" /><stop offset="1" stopColor="#c8f560" /></linearGradient></defs>
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="num text-5xl font-medium text-snow">{Math.round(p * 100)}<span className="text-2xl text-fog">%</span></div>
            <div className="num mt-1 text-xs text-fog">{(job?.elapsed ?? 0).toFixed(0)}s elapsed</div>
          </div>
        </div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-acid">Stress testing</div>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-snow">{title}</h2>
        <div className="mt-2 h-5 overflow-hidden text-sm text-fog">
          <AnimatePresence mode="wait">
            <motion.div key={job?.detail} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.25 }} className="num truncate">{job?.detail ?? "Starting"}</motion.div>
          </AnimatePresence>
        </div>
        <ol className="mt-8 space-y-1">
          {STAGES.map(([k, name, sub], i) => {
            const done = current > i || job?.status === "done";
            const active = current === i;
            return (
              <motion.li key={k} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06, ease }} className="relative flex items-center gap-4 rounded-xl px-3 py-2.5">
                {active && <motion.span layoutId="stage" className="absolute inset-0 rounded-xl border border-acid/25 bg-acid/[0.06]" transition={{ type: "spring", stiffness: 300, damping: 32 }} />}
                <span className={cx("relative grid size-7 place-items-center rounded-full border text-[11px] transition-colors", done ? "border-calm bg-calm text-ink" : active ? "border-acid text-acid" : "border-line-2 text-fog")}>
                  {done ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}><Check className="size-3.5" strokeWidth={3} /></motion.span> : i + 1}
                  {active && <span className="absolute inset-0 animate-ping rounded-full border border-acid/60" />}
                </span>
                <span className="relative flex-1"><span className={cx("text-sm", done || active ? "text-snow" : "text-fog")}>{name}</span><span className="ml-2 text-xs text-fog">{sub}</span></span>
                {active && <span className="relative h-px w-24 overflow-hidden rounded bg-line"><span className="flow absolute inset-0" /></span>}
              </motion.li>
            );
          })}
        </ol>
        {job?.status === "error" && <div className="mt-6 rounded-xl border border-fail/30 bg-fail/5 px-4 py-3 text-sm text-fail">{job.error}</div>}
      </div>
    </div>
  );
}
