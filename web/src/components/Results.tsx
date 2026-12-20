import { AnimatePresence, motion } from "motion/react";
import { Download, FileJson, RotateCcw } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { downloadJson, downloadZip, type Report, type ScenarioRow } from "../api";
import { Button, CountUp, Figure, Figure2, InkBar, Section, cx, ease, fmt, inkDensity, label, pct, stress } from "./ui";

const SEV = ["low", "medium", "high", "observed"];
const axis = { tick: { fill: "#6f675b", fontSize: 11, fontFamily: "IBM Plex Mono" }, stroke: "#16130f" };
const tip = { contentStyle: { background: "#f8f5ee", border: "1px solid #16130f", borderRadius: 0, fontSize: 12, fontFamily: "IBM Plex Mono", color: "#16130f" } };
const sub = (s: ScenarioRow) => (s.scenario.includes(":") ? s.scenario.split(":").slice(1).join(":") : s.severity);

/** The verdict, set like a report's abstract, with a rubber stamp. */
function Abstract({ r, title }: { r: Report; title: string }) {
  const m = r.summary.primary_metric;
  const w = r.scenarios[0];
  const crash = !!w?.error;
  const after = w && typeof w[m] === "number" ? (w[m] as number) : null;
  const end = w?.description ? (/[.!?]$/.test(w.description) ? "" : ".") : "";
  return (
    <section className="relative border-b border-ink pb-10 pt-8 sm:pt-12">
      <p className="smallcaps text-graphite">Report · {title} · {r.summary.task}</p>
      <h1 className="serif mt-4 max-w-4xl text-[2.4rem] leading-[1.02] tracking-[-0.02em] text-ink sm:text-6xl">
        The model breaks under <span className="marker">{label(w?.family ?? "no scenario")}{w && w.severity !== "observed" ? `, ${w.severity}` : ""}</span>.
      </h1>
      <p className="serif-text mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">
        {w?.description}{end} {crash ? <>The model <span className="text-red">raised an error</span> instead of predicting.</> : <>Its {m.toUpperCase()} fell from {fmt(r.summary.baseline)} to {fmt(after)}, a loss of {pct(w?.degradation)}.</>}
      </p>
      <motion.div initial={{ opacity: 0, scale: 2.4, rotate: -24 }} animate={{ opacity: 1, scale: 1, rotate: -9 }} transition={{ delay: 0.6, type: "spring", stiffness: 260, damping: 15 }}
        className="pointer-events-none absolute right-0 top-6 hidden border-[3px] border-red px-4 py-2 text-center text-red mix-blend-multiply md:block sm:top-10">
        <div className="smallcaps !text-[10px] !tracking-[0.3em]">Breaking point</div>
        <div className="num mt-0.5 text-4xl font-medium leading-none">{crash ? "CRASH" : fmt(after)}</div>
        <div className="smallcaps mt-1 !text-[10px]">{m} · was {fmt(r.summary.baseline)}</div>
      </motion.div>
      <div className="mt-6 inline-flex items-center gap-3 border-2 border-red px-3 py-1.5 text-red md:hidden">
        <span className="smallcaps !text-[10px]">Breaking point</span><span className="num text-xl">{crash ? "CRASH" : fmt(after)}</span><span className="num text-xs">{m} · was {fmt(r.summary.baseline)}</span>
      </div>
    </section>
  );
}

function Ranked({ rows }: { rows: ScenarioRow[] }) {
  const top = rows.slice(0, 12);
  const max = Math.max(...top.map((s) => s.degradation ?? 0), 0.01);
  return (
    <Figure n={2} caption="Relative loss of the primary metric under each scenario, worst first. Bars in red exceed a 10% loss.">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-ink text-left"><th className="smallcaps py-1.5 font-medium text-graphite">#</th><th className="smallcaps py-1.5 font-medium text-graphite">Scenario</th><th className="smallcaps hidden py-1.5 font-medium text-graphite sm:table-cell">Kind</th><th className="smallcaps py-1.5 text-right font-medium text-graphite">Loss</th></tr></thead>
        <tbody>
          {top.map((s, i) => (
            <motion.tr key={s.scenario} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="border-b border-rule align-top" title={s.description}>
              <td className="num w-8 py-2.5 text-xs text-graphite">{String(i + 1).padStart(2, "0")}</td>
              <td className="min-w-0 py-2.5 pr-3">
                <div className="truncate text-ink">{label(s.family)} <span className="text-graphite">· {sub(s)}</span></div>
                <div className="mt-1.5 flex"><InkBar value={s.error ? max : (s.degradation ?? 0)} max={max} color={s.error || (s.degradation ?? 0) > 0.1 ? "var(--color-red)" : "var(--color-ink)"} delay={i * 0.03} /></div>
                {s.error && <div className="num mt-1 line-clamp-2 break-words text-[11px] text-red">{s.error}</div>}
              </td>
              <td className="hidden py-2.5 text-xs italic text-graphite sm:table-cell">{s.kind}</td>
              <td className="num whitespace-nowrap py-2.5 text-right font-medium" style={{ color: s.error ? "var(--color-red)" : stress(s.degradation) }}>{s.error ? "Crash" : pct(s.degradation)}</td>
            </motion.tr>))}
        </tbody>
      </table>
    </Figure>
  );
}

function StressMap({ rows }: { rows: ScenarioRow[] }) {
  const fams = [...new Set(rows.map((s) => s.family))];
  const sevs = SEV.filter((sv) => rows.some((s) => s.severity === sv));
  const cell = (f: string, sv: string) => {
    const xs = rows.filter((s) => s.family === f && s.severity === sv);
    if (!xs.length) return undefined;
    return xs.some((s) => s.error) ? null : Math.max(...xs.map((s) => s.degradation ?? 0));
  };
  return (
    <Figure n={3} caption="Worst loss per stress family and severity, in red ink: the denser the red, the larger the loss. ✕ marks a crash; blank means not tested.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[300px] border-collapse text-xs">
          <thead><tr><th /> {sevs.map((s) => <th key={s} className="smallcaps pb-1.5 text-center font-medium text-graphite">{s}</th>)}</tr></thead>
          <tbody>
            {fams.map((f, i) => (
              <tr key={f}>
                <td className="max-w-[8rem] truncate py-px pr-3 text-right text-ink-2">{label(f)}</td>
                {sevs.map((sv, j) => {
                  const v = cell(f, sv);
                  return (
                    <td key={sv} className="border border-ink/80 p-0">
                      {v === undefined ? <div className="h-9 bg-card" /> : (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: (i + j) * 0.04 }}
                          className="num grid h-9 min-w-[3.2rem] place-items-center text-[11px]"
                          style={v === null ? { background: "var(--color-ink)", color: "var(--color-paper)" } : { background: `color-mix(in oklab, var(--color-red) ${inkDensity(v) * 100}%, var(--color-card))`, color: inkDensity(v) > 0.55 ? "var(--color-paper)" : "var(--color-ink)" }}
                          title={`${label(f)} · ${sv}: ${v === null ? "crash" : pct(v)}`}>
                          {v === null ? "✕" : pct(v)}
                        </motion.div>)}
                    </td>);
                })}
              </tr>))}
          </tbody>
        </table>
      </div>
    </Figure>
  );
}

const TABS = ["Sensitivity", "Subgroups", "Shift tests", "Calibration", "Confidence", "Counterfactuals", "Concept shift"] as const;

function Analysis({ r }: { r: Report }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Sensitivity");
  const f = r.statistical_findings;
  const metric = r.summary.task === "classification" ? "accuracy" : r.summary.primary_metric;
  const Row = ({ k, v, max, val, color, extra }: { k: string; v: number; max: number; val: string; color?: string; extra?: string }) => (
    <li className="flex items-center gap-3 border-b border-rule py-2 text-sm">
      <span className="w-28 shrink-0 truncate text-ink-2 sm:w-52">{k}</span><InkBar value={Math.max(0, v)} max={max} color={color} />
      <span className="num w-14 shrink-0 text-right text-ink">{val}</span>{extra && <span className="num hidden w-14 shrink-0 text-right text-xs text-graphite sm:inline">{extra}</span>}
    </li>);
  return (
    <div>
      <div className="flex gap-5 overflow-x-auto border-b border-rule [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx("relative shrink-0 whitespace-nowrap py-2.5 text-sm transition-colors", tab === t ? "text-ink" : "text-graphite hover:text-ink")}>
            {t}{tab === t && <motion.span layoutId="tab" className="absolute inset-x-0 -bottom-px h-[2px] bg-red" />}
          </button>))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="pt-5">
          {tab === "Sensitivity" && (() => { const rows = r.feature_sensitivity.slice(0, 12); const max = Math.max(...rows.map((x) => x.permutation_degradation), 0.001); return (
            <Figure n={4} caption="Loss of the primary metric when one feature is shuffled. The model leans hardest on the features at the top."><ul>{rows.map((x) => <Row key={x.feature} k={x.feature} v={x.permutation_degradation} max={max} val={pct(x.permutation_degradation, 1)} />)}</ul></Figure>); })()}
          {tab === "Subgroups" && (r.vulnerable_subgroups.length ? (() => { const rows = r.vulnerable_subgroups.slice(0, 12); const max = Math.max(...rows.map((x) => x.gap), 0.01); return (
            <Figure n={4} caption={`${metric} inside each subgroup against the whole evaluation set. Positive means the subgroup does worse; red marks a gap over 10%.`}><ul>{rows.map((x) => <Row key={x.column + x.group} k={`${x.column} = ${x.group}`} v={x.gap} max={max} val={pct(x.gap, 1)} color={x.gap > 0.1 ? "var(--color-red)" : undefined} extra={`n=${x.rows}`} />)}</ul></Figure>); })() : <p className="serif-text italic text-graphite">No subgroup had enough rows to compare.</p>)}
          {tab === "Shift tests" && (
            <div className="grid gap-8 lg:grid-cols-2">{([["Synthetic shift", f.synthetic_covariate_shift], ["Observed shift", f.observed_shift]] as const).map(([name, sh]) => !sh ? (
              <div key={name} className="border border-dashed border-rule-2 p-4 text-sm text-graphite"><div className="serif text-lg text-ink">{name}</div>Attach a reference dataset or include a timestamp column to compare real data.</div>) : (
              <div key={name}>
                <div className="flex items-baseline justify-between border-b border-ink pb-1"><span className="serif text-lg text-ink">{name}</span><span className="num text-[11px] text-graphite">{sh.compared_with ?? sh.kind}</span></div>
                <div className="mt-3 flex items-baseline gap-3"><span className="num text-4xl" style={{ color: (sh.domain_auc ?? 0.5) > 0.75 ? "var(--color-red)" : "var(--color-ink)" }}>{(sh.domain_auc ?? 0.5).toFixed(2)}</span><span className="text-xs leading-relaxed text-graphite">domain-classifier AUC · 0.5 means indistinguishable, 1.0 fully separable</span></div>
                <p className="mt-1 text-sm text-ink-2">{sh.shifted_features.length} of {sh.features.length} features shifted (Bonferroni, α = 0.05).</p>
                <table className="mt-3 w-full text-xs"><tbody>{[...sh.features].sort((a, b) => b.statistic - a.statistic).slice(0, 8).map((x) => (
                  <tr key={x.feature} className="border-b border-rule"><td className="py-1 text-ink-2">{x.feature}</td><td className="py-1 italic text-graphite">{x.test}</td><td className={cx("num py-1 text-right", x.shifted ? "text-red" : "text-graphite")}>p {x.p_adjusted < 0.001 ? "< 0.001" : x.p_adjusted.toFixed(3)}</td></tr>))}</tbody></table>
              </div>))}</div>)}
          {tab === "Calibration" && (f.calibration ? (
            <Figure n={4} caption={`Reliability diagram. Points on the dashed diagonal are perfectly calibrated. ECE ${f.calibration.ece.toFixed(3)}${f.calibration.brier != null ? `, Brier ${f.calibration.brier.toFixed(3)}` : ""}.`}>
              <div className="graph h-64 border border-ink p-2"><ResponsiveContainer><LineChart data={f.calibration.bins} margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
                <CartesianGrid stroke="transparent" /><XAxis dataKey="confidence" type="number" domain={[0, 1]} {...axis} /><YAxis domain={[0, 1]} {...axis} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#6f675b" strokeDasharray="4 4" /><Tooltip {...tip} />
                <Line dataKey="accuracy" stroke="#16130f" strokeWidth={2} dot={{ r: 3.5, fill: "#d4361f", stroke: "#16130f" }} animationDuration={1200} /></LineChart></ResponsiveContainer></div></Figure>
          ) : <p className="serif-text italic text-graphite">Calibration needs a classifier with predicted probabilities.</p>)}
          {tab === "Confidence" && (f.confidence_under_shift.length ? (
            <Figure n={4} caption="Each point is a scenario. Points above the diagonal are more confident than accurate: confidence is not a safe reliability signal under shift.">
              <div className="graph h-72 border border-ink p-2"><ResponsiveContainer><ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
                <XAxis dataKey="accuracy" type="number" domain={[0, 1]} name="accuracy" {...axis} /><YAxis dataKey="mean_confidence" type="number" domain={[0, 1]} name="confidence" {...axis} /><ZAxis range={[46, 46]} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#6f675b" strokeDasharray="4 4" /><Tooltip {...tip} formatter={(v) => (typeof v === "number" ? v.toFixed(3) : String(v))} labelFormatter={() => ""} />
                <Scatter data={f.confidence_under_shift} fill="#d4361f" stroke="#16130f" animationDuration={1000} /></ScatterChart></ResponsiveContainer></div></Figure>
          ) : <p className="serif-text italic text-graphite">Confidence analysis needs predicted probabilities.</p>)}
          {tab === "Counterfactuals" && (f.counterfactuals.length ? (
            <Figure n={4} caption="Share of sampled rows whose prediction changes when one feature moves by at most three standard deviations, with the median move needed."><ul>{f.counterfactuals.slice(0, 12).map((x) => <Row key={x.feature} k={x.feature} v={x.share_changed} max={1} val={pct(x.share_changed)} extra={x.median_std_needed == null ? "—" : `${x.median_std_needed}σ`} />)}</ul></Figure>
          ) : <p className="serif-text italic text-graphite">No numerical features to perturb.</p>)}
          {tab === "Concept shift" && f.concept_shift_experiment && (() => { const c = f.concept_shift_experiment; return (
            <div className="grid gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
              <div className="flex gap-8"><Figure2 label={`${c.metric} before`}>{fmt(c.before)}</Figure2><Figure2 label="after" tone={stress(c.degradation)}><CountUp value={c.after} format={(v) => fmt(v)} /></Figure2></div>
              <blockquote className="serif-text border-l-2 border-ink pl-4 text-[16px] leading-relaxed text-ink-2"><span className="smallcaps not-italic text-red">Labelled experiment</span><br />For {c.affected_rows} rows ({c.feature} above its median) the {c.change}, while every feature stays unchanged. {c.note}</blockquote>
            </div>); })()}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function Results({ r, title, onReset }: { r: Report; title: string; onReset: () => void }) {
  const s = r.summary;
  const repro = r.reproducibility;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
      <div className="flex flex-wrap items-center justify-end gap-2 pt-6">
        <Button variant="ghost" onClick={() => downloadJson(r)}><FileJson className="size-4" />JSON</Button>
        <Button variant="ghost" onClick={() => void downloadZip(r)}><Download className="size-4" />CSV</Button>
        <Button onClick={onReset}><RotateCcw className="size-4" />New experiment</Button>
      </div>
      <Abstract r={r} title={title} />
      <div className="grid grid-cols-2 border-b border-ink lg:grid-cols-4">
        {[[`Baseline ${s.primary_metric}`, <CountUp key="b" value={s.baseline} format={(v) => fmt(v)} />, undefined], ["Scenarios tested", <CountUp key="t" value={s.scenarios_tested} />, undefined],
          ["Lost over 10%", <CountUp key="f" value={s.scenarios_failing_over_10pct} />, s.scenarios_failing_over_10pct ? "var(--color-red)" : undefined],
          ["Crashed the model", <CountUp key="c" value={s.scenarios_that_crash_the_model} />, s.scenarios_that_crash_the_model ? "var(--color-red)" : undefined]].map(([k, v, tone], i) => (
          <div key={k as string} className={cx("px-0 py-2", i % 2 ? "pl-4 sm:pl-6" : "", i > 0 && "lg:border-l lg:border-rule lg:pl-6", i > 1 && "border-t border-rule lg:border-t-0")}><Figure2 label={k as string} tone={tone as string | undefined}>{v}</Figure2></div>))}
      </div>
      <div className="mt-12 space-y-14">
        <Section n="1" title="Where it fails" kicker="Every scenario was scored against the untouched baseline. The worst conditions are listed first.">
          <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0"><Ranked rows={r.scenarios} /><StressMap rows={r.scenarios} /></div>
        </Section>
        <Section n="2" title="Analysis" kicker="Which features the model depends on, who it fails, whether the shift is detectable, and how far its confidence can be trusted."><Analysis r={r} /></Section>
        <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
          <Section n="3" title="Recommendations" kicker="Each one is triggered by a measured finding above.">
            <ol className="space-y-4">{r.mitigations.map((t, i) => (
              <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, ease }} className="flex gap-4">
                <span className="serif w-6 shrink-0 text-2xl leading-none text-red">{i + 1}</span><p className="serif-text text-[16px] leading-relaxed text-ink-2">{t}</p></motion.li>))}</ol>
          </Section>
          <Section n="4" title="Colophon" kicker="Enough to reproduce this report exactly.">
            <dl className="num space-y-1.5 text-xs">
              {[["seed", repro.seed], ["dataset sha-256", `${String(repro.dataset_sha256).slice(0, 20)}…`], ["evaluation rows", repro.evaluation_rows], ["model", repro.model_type], ["shift", repro.shift_version], ["python", repro.python], ["runtime", `${repro.timings_seconds.total.toFixed(1)} s`]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between gap-4 border-b border-dotted border-rule-2 pb-1"><dt className="text-graphite">{k as string}</dt><dd className="truncate text-ink">{String(v)}</dd></div>))}
            </dl>
            <p className="mt-4 text-[11px] leading-relaxed text-graphite">{r.notes.join(" ")}</p>
          </Section>
        </div>
      </div>
    </div>
  );
}
