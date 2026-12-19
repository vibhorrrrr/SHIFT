import { AnimatePresence, motion } from "motion/react";
import { AlertOctagon, Download, FileJson, Fingerprint, RotateCcw, ShieldCheck, Zap } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import type { Report, ScenarioRow } from "../api";
import { Button, CountUp, Panel, PanelHead, Stat, cx, ease, fmt, label, pct, stress } from "./ui";

const SEV = ["low", "medium", "high", "observed"];
const tip = { contentStyle: { background: "#16191e", border: "1px solid #2a2f37", borderRadius: 10, fontSize: 12, color: "#c9ced6" }, cursor: { stroke: "#2a2f37" } };

function Bar({ value, max, color, delay = 0 }: { value: number; max: number; color: string; delay?: number }) {
  const w = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
      <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${color} 45%, transparent), ${color})`, boxShadow: `0 0 12px -2px ${color}` }}
        initial={{ width: 0 }} whileInView={{ width: `${Math.max(w * 100, value > 0 ? 1.5 : 0)}%` }} viewport={{ once: true }} transition={{ duration: 1, delay, ease }} />
    </div>
  );
}

function Verdict({ r }: { r: Report }) {
  const m = r.summary.primary_metric;
  const worst = r.scenarios[0];
  const crash = !!worst?.error;
  const after = worst && typeof worst[m] === "number" ? (worst[m] as number) : null;
  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-panel px-8 py-10">
      <motion.div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full blur-3xl" style={{ background: stress(worst?.degradation ?? null), opacity: 0.18 }} animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 6, repeat: Infinity }} />
      <div className="relative grid items-end gap-8 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.16em]" style={{ color: stress(worst?.degradation ?? null) }}>
            <AlertOctagon className="size-3.5" />Breaking point
          </motion.div>
          <motion.h2 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }} className="mt-3 text-4xl font-semibold tracking-[-0.03em] text-snow md:text-5xl">
            {worst ? `${label(worst.family)}${worst.severity !== "observed" ? ` · ${worst.severity}` : ""}` : "No failures"}
          </motion.h2>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.08, ease }} className="mt-3 max-w-xl text-[15px] leading-relaxed text-fog">
            {worst?.description}{crash && <> The model <span className="text-fail">raised an error</span> instead of predicting.</>}
          </motion.p>
        </div>
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, delay: 0.15, ease }} className="flex items-end gap-5 lg:justify-end">
          <div><div className="text-[11px] uppercase tracking-[0.14em] text-fog">baseline {m}</div><div className="num mt-1 text-3xl text-mist">{fmt(r.summary.baseline)}</div></div>
          <motion.div initial={{ width: 0 }} animate={{ width: 64 }} transition={{ duration: 0.8, delay: 0.4, ease }} className="mb-4 h-px bg-gradient-to-r from-fog/30 to-fail" />
          <div><div className="text-[11px] uppercase tracking-[0.14em] text-fog">under stress</div>
            <div className="num mt-1 text-5xl font-medium" style={{ color: stress(worst?.degradation ?? null) }}>{crash ? "crash" : after != null ? <CountUp value={after} format={(v) => fmt(v)} /> : "—"}</div></div>
        </motion.div>
      </div>
    </section>
  );
}

function Ranked({ rows }: { rows: ScenarioRow[] }) {
  const top = rows.slice(0, 12);
  const max = Math.max(...top.map((s) => (s.degradation == null ? 0 : s.degradation)), 0.01);
  return (
    <Panel delay={0.1}>
      <PanelHead title="Ranked failures" hint="Relative loss of the primary metric under each scenario" />
      <ul className="divide-y divide-line">
        {top.map((s, i) => (
          <motion.li key={s.scenario} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.04, ease }} className="group px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="num w-5 text-xs text-fog">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-snow" title={s.description}>{label(s.family)} <span className="text-fog">· {s.scenario.includes(":") ? s.scenario.split(":").slice(1).join(":") : s.severity}</span></span>
              <span className={cx("rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider", s.kind === "observed" ? "bg-iris/15 text-iris" : "bg-line text-fog")}>{s.kind}</span>
              <span className="num w-16 text-right text-sm" style={{ color: stress(s.degradation) }}>{s.error ? "CRASH" : pct(s.degradation)}</span>
            </div>
            <div className="mt-2 flex items-center gap-3 pl-8"><Bar value={s.error ? max : (s.degradation ?? 0)} max={max} color={stress(s.degradation)} delay={0.1 + i * 0.04} /></div>
            {s.error && <div className="mt-1.5 truncate pl-8 font-mono text-[11px] text-fail/80">{s.error}</div>}
          </motion.li>
        ))}
      </ul>
    </Panel>
  );
}

function Heatmap({ rows }: { rows: ScenarioRow[] }) {
  const fams = [...new Set(rows.map((s) => s.family))];
  const cell = (f: string, sev: string) => {
    const xs = rows.filter((s) => s.family === f && s.severity === sev);
    if (!xs.length) return undefined;
    return xs.some((s) => s.error) ? null : Math.max(...xs.map((s) => s.degradation ?? 0));
  };
  const sevs = SEV.filter((sv) => rows.some((s) => s.severity === sv));
  return (
    <Panel delay={0.16}>
      <PanelHead title="Stress map" hint="Worst degradation per family and severity" />
      <div className="overflow-x-auto p-5">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead><tr><th />{sevs.map((s) => <th key={s} className="pb-1 text-center font-normal capitalize text-fog">{s}</th>)}</tr></thead>
          <tbody>
            {fams.map((f, i) => (
              <tr key={f}>
                <td className="pr-3 text-right text-mist">{label(f)}</td>
                {sevs.map((sv, j) => {
                  const v = cell(f, sv);
                  return (
                    <td key={sv} className="p-0">
                      {v === undefined ? <div className="h-9 rounded-md border border-dashed border-line" /> : (
                        <motion.div initial={{ opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ delay: (i + j) * 0.035, type: "spring", stiffness: 300, damping: 22 }}
                          title={`${label(f)} · ${sv}: ${v === null ? "crash" : pct(v)}`}
                          className="num grid h-9 place-items-center rounded-md text-[11px] font-medium text-ink"
                          style={{ background: stress(v), opacity: v === null ? 1 : Math.min(1, 0.35 + Math.min(v, 1) * 0.9) }}>
                          {v === null ? "✕" : pct(v)}
                        </motion.div>)}
                    </td>);
                })}
              </tr>))}
          </tbody>
        </table>
        <div className="mt-4 flex items-center gap-4 text-[11px] text-fog">{[[0, "≤2%"], [0.08, "≤10%"], [0.3, "≤35%"], [1, ">35%"], [null, "crash"]].map(([v, t]) => <span key={String(t)} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: stress(v as number | null) }} />{t}</span>)}</div>
      </div>
    </Panel>
  );
}

const TABS = ["Sensitivity", "Subgroups", "Shift tests", "Calibration", "Confidence", "Counterfactuals", "Concept shift"] as const;

function Analysis({ r }: { r: Report }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Sensitivity");
  const f = r.statistical_findings;
  const metric = r.summary.task === "classification" ? "accuracy" : r.summary.primary_metric;
  return (
    <Panel delay={0.1}>
      <div className="flex gap-1 overflow-x-auto border-b border-line px-3" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx("relative whitespace-nowrap px-3 py-3.5 text-[13px] transition-colors", tab === t ? "text-snow" : "text-fog hover:text-mist")}>
            {t}{tab === t && <motion.span layoutId="tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-acid shadow-[0_0_12px_var(--color-acid)]" />}
          </button>))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="p-5">
          {tab === "Sensitivity" && (() => { const rows = r.feature_sensitivity.slice(0, 14); const max = Math.max(...rows.map((x) => x.permutation_degradation), 0.001); return (
            <div><p className="mb-4 text-xs text-fog">Loss of the primary metric when one feature is shuffled. Higher means the model leans on it.</p>
              <ul className="space-y-2.5">{rows.map((x, i) => (<li key={x.feature} className="flex items-center gap-3 text-xs"><span className="w-44 truncate text-right text-mist">{x.feature}</span><Bar value={Math.max(0, x.permutation_degradation)} max={max} color="var(--color-acid)" delay={i * 0.03} /><span className="num w-14 text-right text-snow">{pct(x.permutation_degradation, 1)}</span></li>))}</ul></div>); })()}
          {tab === "Subgroups" && (r.vulnerable_subgroups.length ? (() => { const rows = r.vulnerable_subgroups.slice(0, 12); const max = Math.max(...rows.map((x) => x.gap), 0.01); return (
            <div><p className="mb-4 text-xs text-fog">{metric} inside each subgroup compared with the whole evaluation set. Positive gap means worse.</p>
              <ul className="space-y-2.5">{rows.map((x, i) => (<li key={x.column + x.group} className="flex items-center gap-3 text-xs"><span className="w-52 truncate text-right text-mist">{x.column} <span className="text-fog">= {x.group}</span></span><Bar value={Math.max(0, x.gap)} max={max} color={stress(x.gap)} delay={i * 0.03} /><span className="num w-14 text-right" style={{ color: stress(x.gap) }}>{pct(x.gap, 1)}</span><span className="num w-12 text-right text-fog">n={x.rows}</span></li>))}</ul></div>); })() : <p className="text-sm text-fog">No subgroup had enough rows to compare.</p>)}
          {tab === "Shift tests" && (
            <div className="grid gap-6 lg:grid-cols-2">{[["Synthetic shift", f.synthetic_covariate_shift], ["Observed shift", f.observed_shift]].map(([name, s]) => {
              const sh = s as Report["statistical_findings"]["observed_shift"];
              if (!sh) return <div key={name as string} className="rounded-xl border border-dashed border-line-2 p-5 text-sm text-fog"><div className="text-snow">{name as string}</div>Upload a reference dataset or include a timestamp column to compare real data.</div>;
              const auc = sh.domain_auc ?? 0.5;
              return (<div key={name as string} className="rounded-xl border border-line p-5">
                <div className="flex items-baseline justify-between"><span className="text-sm text-snow">{name as string}</span><span className="text-[11px] text-fog">{sh.compared_with ?? sh.kind}</span></div>
                <div className="mt-4 flex items-center gap-5">
                  <div className="relative size-24"><svg viewBox="0 0 100 100" className="size-full -rotate-90"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-line)" strokeWidth="8" />
                    <motion.circle cx="50" cy="50" r="42" fill="none" stroke={auc > 0.75 ? "var(--color-fail)" : auc > 0.6 ? "var(--color-warn)" : "var(--color-calm)"} strokeWidth="8" strokeLinecap="round" strokeDasharray={264} initial={{ strokeDashoffset: 264 }} animate={{ strokeDashoffset: 264 * (1 - (auc - 0.5) / 0.5) }} transition={{ duration: 1.2, ease }} /></svg>
                    <div className="num absolute inset-0 grid place-items-center text-lg text-snow">{auc.toFixed(2)}</div></div>
                  <div className="text-xs leading-relaxed text-fog"><span className="text-mist">Domain-classifier AUC.</span> 0.5 means the two samples are indistinguishable; 1.0 means fully separable.<div className="mt-2 text-snow">{sh.shifted_features.length} of {sh.features.length} features shifted (Bonferroni, α 0.05)</div></div>
                </div>
                <div className="mt-4 max-h-48 space-y-1 overflow-y-auto">{[...sh.features].sort((a, b) => b.statistic - a.statistic).slice(0, 10).map((x) => (<div key={x.feature} className="flex items-center gap-2 text-[11px]"><span className={cx("size-1.5 rounded-full", x.shifted ? "bg-fail" : "bg-calm")} /><span className="flex-1 truncate text-mist">{x.feature}</span><span className="text-fog">{x.test}</span><span className="num w-20 text-right text-fog">p {x.p_adjusted < 0.001 ? "<0.001" : x.p_adjusted.toFixed(3)}</span></div>))}</div>
              </div>); })}</div>)}
          {tab === "Calibration" && (f.calibration ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_220px]"><div className="h-72"><ResponsiveContainer><LineChart data={f.calibration.bins} margin={{ top: 8, right: 8, bottom: 8, left: -12 }}>
              <CartesianGrid stroke="#1f232a" strokeDasharray="3 3" /><XAxis dataKey="confidence" type="number" domain={[0, 1]} tick={{ fill: "#8b93a1", fontSize: 11 }} stroke="#2a2f37" /><YAxis domain={[0, 1]} tick={{ fill: "#8b93a1", fontSize: 11 }} stroke="#2a2f37" />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#8b93a1" strokeDasharray="4 4" /><Tooltip {...tip} />
              <Line dataKey="accuracy" stroke="#c8f560" strokeWidth={2.5} dot={{ r: 4, fill: "#c8f560" }} animationDuration={1400} /></LineChart></ResponsiveContainer></div>
              <div className="space-y-3"><Stat label="Expected calibration error" tone={f.calibration.ece > 0.05 ? "var(--color-warn)" : "var(--color-calm)"}><CountUp value={f.calibration.ece} format={(v) => v.toFixed(3)} /></Stat>{f.calibration.brier != null && <Stat label="Brier score"><CountUp value={f.calibration.brier} format={(v) => v.toFixed(3)} /></Stat>}<p className="px-5 text-xs text-fog">Points on the dashed line are perfectly calibrated.</p></div></div>
          ) : <p className="text-sm text-fog">Calibration needs a classifier with predicted probabilities.</p>)}
          {tab === "Confidence" && (f.confidence_under_shift.length ? (
            <div><p className="mb-2 text-xs text-fog">Each dot is a scenario. Above the diagonal the model is more confident than it is accurate.</p>
              <div className="h-80"><ResponsiveContainer><ScatterChart margin={{ top: 8, right: 8, bottom: 8, left: -12 }}><CartesianGrid stroke="#1f232a" strokeDasharray="3 3" />
                <XAxis dataKey="accuracy" type="number" domain={[0, 1]} name="accuracy" tick={{ fill: "#8b93a1", fontSize: 11 }} stroke="#2a2f37" /><YAxis dataKey="mean_confidence" type="number" domain={[0, 1]} name="confidence" tick={{ fill: "#8b93a1", fontSize: 11 }} stroke="#2a2f37" /><ZAxis range={[60, 60]} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#8b93a1" strokeDasharray="4 4" /><Tooltip {...tip} formatter={(v) => (typeof v === "number" ? v.toFixed(3) : String(v))} labelFormatter={() => ""} />
                <Scatter data={f.confidence_under_shift} fill="#ff7a45" animationDuration={1200} /></ScatterChart></ResponsiveContainer></div></div>
          ) : <p className="text-sm text-fog">Confidence analysis needs predicted probabilities.</p>)}
          {tab === "Counterfactuals" && (f.counterfactuals.length ? (
            <div><p className="mb-4 text-xs text-fog">Share of sampled rows whose prediction changes when one feature moves by at most 3 standard deviations, and the median move needed.</p>
              <ul className="space-y-2.5">{f.counterfactuals.slice(0, 14).map((x, i) => (<li key={x.feature} className="flex items-center gap-3 text-xs"><span className="w-44 truncate text-right text-mist">{x.feature}</span><Bar value={x.share_changed} max={1} color="var(--color-iris)" delay={i * 0.03} /><span className="num w-12 text-right text-snow">{pct(x.share_changed)}</span><span className="num w-20 text-right text-fog">{x.median_std_needed == null ? "—" : `${x.median_std_needed}σ`}</span></li>))}</ul></div>
          ) : <p className="text-sm text-fog">No numerical features to perturb.</p>)}
          {tab === "Concept shift" && (f.concept_shift_experiment ? (() => { const c = f.concept_shift_experiment; return (
            <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]"><div className="flex items-end gap-6"><Stat label={`${c.metric} before`}>{fmt(c.before)}</Stat><Stat label="after" tone={stress(c.degradation)}><CountUp value={c.after} format={(v) => fmt(v)} /></Stat></div>
              <div className="rounded-xl border border-iris/25 bg-iris/5 p-4 text-sm leading-relaxed text-mist"><div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-iris">Labelled experiment</div>For {c.affected_rows} rows ({c.feature} above its median) the {c.change}. Features are unchanged. {c.note}</div></div>); })() : null)}
        </motion.div>
      </AnimatePresence>
    </Panel>
  );
}

export default function Results({ r, jobId, title, onReset }: { r: Report; jobId: string; title: string; onReset: () => void }) {
  const s = r.summary;
  const repro = r.reproducibility;
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-fog">Report · <span className="text-snow">{title}</span> · <span className="capitalize">{s.task}</span></div>
        <div className="flex gap-2">
          <a href={`/api/jobs/${jobId}/report.json`}><Button variant="ghost"><FileJson className="size-4" />JSON</Button></a>
          <a href={`/api/jobs/${jobId}/report.zip`}><Button variant="ghost"><Download className="size-4" />CSV bundle</Button></a>
          <Button onClick={onReset}><RotateCcw className="size-4" />New test</Button>
        </div>
      </div>
      <Verdict r={r} />
      <Panel delay={0.05} className="grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x">
        <Stat label={`Baseline ${s.primary_metric}`}><CountUp value={s.baseline} format={(v) => fmt(v)} /></Stat>
        <Stat label="Scenarios tested"><CountUp value={s.scenarios_tested} /></Stat>
        <Stat label="Over 10% worse" tone={s.scenarios_failing_over_10pct ? "var(--color-hot)" : "var(--color-calm)"}><CountUp value={s.scenarios_failing_over_10pct} /></Stat>
        <Stat label="Crash the model" tone={s.scenarios_that_crash_the_model ? "var(--color-fail)" : "var(--color-calm)"}><CountUp value={s.scenarios_that_crash_the_model} /></Stat>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]"><Ranked rows={r.scenarios} /><Heatmap rows={r.scenarios} /></div>
      <Analysis r={r} />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel delay={0.1}>
          <PanelHead title="What to do about it" hint="Each recommendation is triggered by a measured finding" right={<ShieldCheck className="size-4 text-acid" />} />
          <ol className="divide-y divide-line">{r.mitigations.map((t, i) => (
            <motion.li key={i} initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06, ease }} className="flex gap-4 px-5 py-4 text-sm leading-relaxed text-mist">
              <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-acid/10 text-[11px] text-acid">{i + 1}</span>{t}</motion.li>))}</ol>
        </Panel>
        <Panel delay={0.16}>
          <PanelHead title="Reproducibility" right={<Fingerprint className="size-4 text-fog" />} />
          <dl className="space-y-2.5 p-5 text-xs">
            {[["Seed", repro.seed], ["Dataset SHA-256", `${String(repro.dataset_sha256).slice(0, 16)}…`], ["Evaluation rows", repro.evaluation_rows], ["Model", repro.model_type], ["SHIFT", repro.shift_version], ["Python", repro.python], ["Runtime", `${repro.timings_seconds.total.toFixed(1)} s`]].map(([k, v]) => (
              <div key={k as string} className="flex justify-between gap-4"><dt className="text-fog">{k as string}</dt><dd className="num truncate text-mist">{String(v)}</dd></div>))}
          </dl>
          <div className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-fog"><Zap className="mr-1 inline size-3 text-acid" />{r.notes[0]}</div>
        </Panel>
      </div>
    </div>
  );
}
