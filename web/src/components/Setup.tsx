import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Paperclip, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { profile as fetchProfile, type Meta, type Profile } from "../api";
import { Button, Check, Figure, Section, cx, ease, label } from "./ui";

export type RunRequest = { form: FormData; title: string };

/** Fig. 1: a seismograph pen draws a calm trace that fractures. Illustrative only. */
function Seismograph() {
  const pts: string[] = [];
  for (let x = 0; x <= 560; x += 4) {
    const calm = Math.sin(x / 22) * 6 + Math.sin(x / 9) * 2.5;
    const shock = x > 360 ? Math.sin(x * 1.7) * Math.min(70, (x - 360) * 0.9) * Math.exp(-(x - 360) / 260) : 0;
    pts.push(`${x},${(80 + calm + shock).toFixed(1)}`);
  }
  const d = `M${pts.join(" L")}`;
  return (
    <div className="graph relative overflow-hidden border border-ink">
      <svg viewBox="0 0 560 160" className="block h-40 w-full sm:h-48" preserveAspectRatio="none" aria-hidden>
        <defs><clipPath id="seis-reveal"><motion.rect x="0" y="0" height="160" initial={{ width: 0 }} animate={{ width: 560 }} transition={{ duration: 3.2, ease: "linear", delay: 0.3 }} /></clipPath></defs>
        <path d={d} fill="none" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" clipPath="url(#seis-reveal)" />
        <motion.line x1="360" x2="360" y1="6" y2="154" stroke="var(--color-red)" strokeDasharray="3 4" strokeWidth="1.2" vectorEffect="non-scaling-stroke"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.3 }} />
      </svg>
      <motion.div className="absolute top-2 text-[10px] font-medium uppercase tracking-[0.14em] text-red" style={{ left: "65.5%" }} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.4 }}>breaking point</motion.div>
      <div className="absolute bottom-1.5 left-2 num text-[10px] text-graphite">shift severity →</div>
    </div>
  );
}

function Attach({ text, accept, file, onFile }: { text: string; accept: string; file: File | null; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); };
  return (
    <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
      className={cx("flex w-full min-w-0 items-center gap-3 border border-dashed px-4 py-3.5 text-left transition-colors", over ? "border-red bg-red-2/40" : file ? "border-ink bg-card" : "border-rule-2 hover:border-ink")}>
      <Paperclip className="size-4 shrink-0 text-graphite" />
      <span className="min-w-0"><span className="block truncate text-sm text-ink">{file ? file.name : text}</span><span className="num text-[11px] text-graphite">{file ? `${(file.size / 1024).toFixed(0)} KB · replace` : `drop or browse · ${accept}`}</span></span>
      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </button>
  );
}

function Specimen({ p }: { p: Profile }) {
  const f = p.kinds.numerical.length + p.kinds.categorical.length + p.kinds.datetime.length;
  const rows: [string, number | string][] = [["Rows", p.rows], ["Features", f], ["Numerical", p.kinds.numerical.length], ["Categorical", p.kinds.categorical.length], ["Timestamp", p.kinds.datetime.length], ["Duplicates", p.duplicates], ["Columns with gaps", Object.keys(p.missing).length]];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, ease }}>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-b border-rule">
              <td className="py-1.5 text-ink-2">{k}</td>
              <td className="py-1.5 text-right"><span className="num text-ink">{v}</span></td>
            </tr>))}
          <tr className="border-b border-rule"><td className="py-1.5 text-ink-2">Task</td><td className="py-1.5 text-right capitalize text-ink">{p.task}</td></tr>
        </tbody>
      </table>
      {p.task === "classification" && (
        <div className="mt-4">
          <div className="smallcaps mb-2 text-graphite">Class balance</div>
          <div className="flex h-6 w-full overflow-hidden border border-ink">
            {Object.entries(p.class_balance).map(([k, v], i) => (
              <motion.div key={k} initial={{ width: 0 }} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.9, delay: 0.1 * i, ease }}
                className={cx("num flex items-center justify-center text-[11px]", i % 2 ? "bg-card text-ink" : "bg-ink text-paper")}>{k}: {(v * 100).toFixed(1)}%</motion.div>))}
          </div>
        </div>)}
      {[...p.warnings, ...p.leakage.map((l) => `Possible leakage: ${l.feature} (${l.reason})`)].map((w) => (
        <p key={w} className="mt-3 border-l-2 border-red pl-3 text-xs text-red">{w}</p>))}
    </motion.div>
  );
}

export default function Setup({ meta, onRun }: { meta: Meta; onRun: (r: RunRequest) => void }) {
  const [source, setSource] = useState<string>(Object.keys(meta.examples)[0]);
  const [data, setData] = useState<File | null>(null);
  const [model, setModel] = useState<File | null>(null);
  const [trust, setTrust] = useState(false);
  const [target, setTarget] = useState("");
  const [columns, setColumns] = useState<string[]>([]);
  const [prof, setProf] = useState<Profile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [families, setFamilies] = useState<string[]>(meta.families);
  const [levels, setLevels] = useState<string[]>(meta.levels);
  const [seed, setSeed] = useState(42);
  const [repeats, setRepeats] = useState(3);
  const upload = source === "upload";
  const pickle = model && !/\.(pt2|pt|pth)$/i.test(model.name);

  useEffect(() => {
    const fd = new FormData();
    if (upload) { if (!data) { setProf(null); return; } fd.append("dataset", data); if (target) fd.append("target", target); }
    else fd.append("example", source);
    setErr(null);
    fetchProfile(fd).then((r) => { setProf(r.profile); setColumns(r.columns); setTarget(r.profile.target); }).catch((e) => { setProf(null); setErr(e.message); });
  }, [source, data, target, upload]);

  const ready = !!prof && (!upload || (model && (!pickle || trust))) && families.length > 0 && levels.length > 0;
  const run = () => {
    const fd = new FormData();
    if (upload) { fd.append("dataset", data!); fd.append("model_file", model!); fd.append("trust_model", String(trust)); } else fd.append("example", source);
    fd.append("target", target); fd.append("seed", String(seed)); fd.append("repeats", String(repeats));
    fd.append("families", JSON.stringify(families.length === meta.families.length ? [] : families)); fd.append("levels", JSON.stringify(levels));
    onRun({ form: fd, title: upload ? data!.name : meta.examples[source].title });
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const specimens = [...Object.entries(meta.examples).map(([k, ex]) => ({ k, title: ex.title, blurb: ex.blurb, tag: ex.task })), { k: "upload", title: "Your own model", blurb: "CSV or Parquet, plus a scikit-learn, torch.export or TorchScript model.", tag: "upload" }];

  return (
    <div className="wrap pb-20">
      <section className="grid gap-8 border-b border-ink py-10 sm:py-14 lg:grid-cols-[1fr_1.05fr] lg:items-end">
        <div>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="smallcaps text-red">A robustness experiment, run in your browser</motion.p>
          <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }} className="serif mt-4 text-[3rem] leading-[0.95] tracking-[-0.02em] text-ink sm:text-[4.2rem] lg:text-[5rem]">
            Find where your model <em className="text-red" style={{ fontVariationSettings: '"opsz" 144, "SOFT" 100, "WONK" 1' }}>breaks</em>.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease }} className="serif-text mt-5 max-w-md text-[17px] leading-relaxed text-ink-2">
            SHIFT subjects a trained model to controlled distribution shifts, measures how far it falls under each one, and writes up the conditions it fails, with the statistics to back every finding.
          </motion.p>
        </div>
        <Figure n={1} caption="Illustrative trace: performance holds under mild shift, then fractures. SHIFT finds where that happens for your model.">
          <Seismograph />
        </Figure>
      </section>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-14 [&>*]:min-w-0">
        <div className="min-w-0 space-y-12">
          <Section n="1" title="Specimen" kicker="Choose the model to examine: a bundled example, or your own data and trained model.">
            <div className="grid gap-px border border-ink bg-ink sm:grid-cols-3">
              {specimens.map((s, i) => (
                <motion.button key={s.k} type="button" onClick={() => setSource(s.k)} whileTap={{ scale: 0.99 }}
                  className={cx("relative flex flex-col items-start p-4 text-left transition-colors", source === s.k ? "bg-ink text-paper" : "bg-card text-ink hover:bg-paper-2")}>
                  <span className={cx("num text-[11px]", source === s.k ? "text-paper/60" : "text-graphite")}>No. {String(i + 1).padStart(2, "0")} · {s.tag}</span>
                  <span className="serif mt-3 text-xl leading-tight">{s.title}</span>
                  <span className={cx("mt-2 text-xs leading-relaxed", source === s.k ? "text-paper/75" : "text-graphite")}>{s.blurb}</span>
                  {source === s.k && <motion.span layoutId="specimen" className="absolute right-3 top-3 size-2 rounded-full bg-red" />}
                </motion.button>))}
            </div>
            <AnimatePresence initial={false}>
              {upload && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                  <div className="space-y-2 pt-4">
                    <Attach text="Attach the evaluation dataset" accept=".csv,.parquet" file={data} onFile={(f) => { setData(f); setTarget(""); }} />
                    <Attach text="Attach the trained model" accept=".joblib,.pkl,.pt2,.pt,.pth" file={model} onFile={setModel} />
                    {pickle && (
                      <label className="flex cursor-pointer items-start gap-3 border border-red bg-red-2/30 p-3 text-xs text-ink-2">
                        <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="mt-0.5 accent-[var(--color-red)]" />
                        <span><span className="flex items-center gap-1.5 font-semibold text-red"><ShieldAlert className="size-3.5" />Pickle files can run code</span>{meta.trust_warning} I trust this file.</span>
                      </label>)}
                  </div>
                </motion.div>)}
            </AnimatePresence>
          </Section>

          <Section n="2" title="Specimen profile" kicker="Read directly from the file: types, balance, quality and leakage checks."
            right={columns.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-graphite">target
                <select value={target} onChange={(e) => setTarget(e.target.value)} className="num border-b border-ink bg-transparent py-0.5 text-xs text-ink focus:outline-none" aria-label="Target column">
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select></label>)}>
            {err && <p className="border-l-2 border-red pl-3 text-sm text-red">{err}</p>}
            {!prof && !err && <p className="serif-text italic text-graphite">Reading the specimen…</p>}
            {prof && <Specimen key={`${source}-${prof.target}`} p={prof} />}
          </Section>
        </div>

        <Section n="3" title="Protocol" kicker="Every scenario is seeded, so the experiment can be repeated exactly." className="lg:sticky lg:top-8 lg:self-start">
          <div className="space-y-7">
            <div>
              <div className="mb-2 flex items-baseline justify-between"><span className="smallcaps text-graphite">Stress families</span>
                <button className="text-xs text-graphite underline-offset-4 hover:text-ink hover:underline" onClick={() => setFamilies(families.length === meta.families.length ? [] : meta.families)}>{families.length === meta.families.length ? "clear all" : "select all"}</button></div>
              <div className="grid grid-cols-2 gap-x-4">{meta.families.map((f) => <Check key={f} on={families.includes(f)} onClick={() => toggle(families, setFamilies, f)}>{label(f)}</Check>)}</div>
            </div>
            <div>
              <div className="smallcaps mb-2 text-graphite">Severity</div>
              <div className="flex gap-6">{meta.levels.map((l) => <Check key={l} on={levels.includes(l)} onClick={() => toggle(levels, setLevels, l)}>{l}</Check>)}</div>
            </div>
            <div className="grid grid-cols-2 gap-6">
              <label className="smallcaps block text-graphite">Seed<input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} className="num mt-2 block w-full border-b border-ink bg-transparent py-1 text-lg normal-case tracking-normal text-ink focus:outline-none" /></label>
              <label className="smallcaps block text-graphite">Repeats <span className="num normal-case tracking-normal text-ink">{repeats}</span>
                <input type="range" min={1} max={10} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} className="mt-4 w-full accent-[var(--color-ink)]" /></label>
            </div>
            <Button onClick={run} disabled={!ready} className="w-full py-3.5 text-[15px]">Begin the experiment <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></Button>
            <p className="text-[11px] leading-relaxed text-graphite">Synthetic scenarios perturb the evaluation data; observed ones use real structure already in it. Results are measured, never generated.</p>
          </div>
        </Section>
      </div>
    </div>
  );
}
