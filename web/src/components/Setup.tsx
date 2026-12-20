import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowRight, Database, FileUp, FlaskConical, ShieldAlert, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { profile as fetchProfile, type Meta, type Profile } from "../api";
import { Button, Chip, CountUp, Panel, PanelHead, Spotlight, cx, ease, label } from "./ui";

export type RunRequest = { form: FormData; title: string };

/** A signal that runs clean, then fractures: the product in one line. */
function BreakingSignal() {
  const clean = "M0 60 C 40 60, 60 30, 100 30 S 160 90, 200 90 S 260 30, 300 30";
  const broken = "M300 30 L 318 12 L 330 96 L 344 22 L 356 80 L 370 44 L 390 70 L 420 58 L 460 60";
  return (
    <svg viewBox="0 0 460 120" className="h-28 w-full max-w-xl" aria-hidden>
      <defs>
        <linearGradient id="sig" x1="0" x2="1"><stop offset="0" stopColor="#c8f560" stopOpacity=".15" /><stop offset=".6" stopColor="#c8f560" /><stop offset="1" stopColor="#c8f560" /></linearGradient>
        <linearGradient id="brk" x1="0" x2="1"><stop offset="0" stopColor="#ffb547" /><stop offset=".5" stopColor="#ff7a45" /><stop offset="1" stopColor="#ff4d5e" /></linearGradient>
        <filter id="glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <motion.path d={clean} fill="none" stroke="url(#sig)" strokeWidth="2.5" strokeLinecap="round" filter="url(#glow)"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease }} />
      <motion.path d={broken} fill="none" stroke="url(#brk)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)"
        initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.9, delay: 1.3, ease: "easeOut" }} />
      <motion.circle cx="300" cy="30" r="5" fill="#ff4d5e" initial={{ scale: 0 }} animate={{ scale: [0, 1.8, 1] }} transition={{ delay: 1.3, duration: 0.6 }} />
      <motion.circle cx="300" cy="30" r="5" fill="none" stroke="#ff4d5e" initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 4, opacity: 0 }} transition={{ delay: 1.4, duration: 1.6, repeat: Infinity, repeatDelay: 0.6 }} />
    </svg>
  );
}

function Drop({ label: text, accept, file, onFile, icon }: { label: string; accept: string; file: File | null; onFile: (f: File) => void; icon: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); };
  return (
    <motion.button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
      animate={{ scale: over ? 1.02 : 1 }} className={cx("flex w-full min-w-0 items-center gap-4 rounded-lg border border-dashed px-4 py-4 text-left transition-colors", over ? "border-acid bg-acid/5" : file ? "border-calm/40 bg-calm/5" : "border-line-2 hover:border-fog/50")}>
      <span className={cx("grid size-10 shrink-0 place-items-center rounded-lg", file ? "bg-calm/15 text-calm" : "bg-panel-2 text-fog")}>{icon}</span>
      <span className="min-w-0"><span className="block truncate text-sm text-snow">{file ? file.name : text}</span><span className="text-xs text-fog">{file ? `${(file.size / 1024).toFixed(0)} KB · click to replace` : `Drop a file or click · ${accept}`}</span></span>
      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </motion.button>
  );
}

function ProfileView({ p }: { p: Profile }) {
  const kinds = [["numerical", p.kinds.numerical.length, "var(--color-iris)"], ["categorical", p.kinds.categorical.length, "var(--color-acid)"], ["datetime", p.kinds.datetime.length, "var(--color-warn)"]] as const;
  const total = kinds.reduce((n, k) => n + k[1], 0) || 1;
  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.5, ease }} className="overflow-hidden">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
        {[["Rows", p.rows], ["Features", total], ["Duplicates", p.duplicates], ["Missing cols", Object.keys(p.missing).length]].map(([k, v]) => (
          <div key={k as string} className="bg-panel px-4 py-3"><div className="text-[10px] uppercase tracking-[0.14em] text-fog">{k}</div><CountUp value={v as number} className="mt-1 block text-xl text-snow" /></div>
        ))}
      </div>
      <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-line">
        {kinds.map(([k, n, c], i) => n > 0 && <motion.div key={k} initial={{ width: 0 }} animate={{ width: `${(n / total) * 100}%` }} transition={{ duration: 0.9, delay: 0.15 * i, ease }} style={{ background: c }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-fog">{kinds.map(([k, n, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: c }} />{n} {k}</span>)}<span className="ml-auto capitalize text-mist">{p.task}</span></div>
      {p.task === "classification" && Object.keys(p.class_balance).length > 0 && (
        <div className="mt-4 space-y-1.5">{Object.entries(p.class_balance).map(([k, v], i) => (
          <div key={k} className="flex items-center gap-3 text-xs"><span className="w-16 truncate text-fog">class {k}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><motion.div className="h-full rounded-full bg-acid/80" initial={{ width: 0 }} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.9, delay: 0.2 + i * 0.1, ease }} /></div>
            <span className="num w-12 text-right text-mist">{(v * 100).toFixed(1)}%</span></div>))}</div>
      )}
      {[...p.warnings, ...p.leakage.map((l) => `Possible leakage: ${l.feature} (${l.reason})`)].map((w) => (
        <div key={w} className="mt-3 flex items-start gap-2 rounded-lg border border-warn/25 bg-warn/5 px-3 py-2 text-xs text-warn"><AlertTriangle className="mt-px size-3.5 shrink-0" />{w}</div>
      ))}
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

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <section className="grid items-center gap-6 py-10 sm:gap-10 sm:py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <div>
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-panel px-3 py-1 text-xs text-fog">
            <span className="size-1.5 animate-pulse rounded-full bg-acid" />{meta.hosted ? "Open source · no external AI APIs · runs locally too" : "Runs locally · no external APIs · offline"}
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.08, ease }} className="mt-6 text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.04em] text-snow sm:text-5xl md:text-6xl">
            Find where your<br />model <span className="text-hot">breaks</span>.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.16, ease }} className="mt-5 max-w-md text-[15px] leading-relaxed text-fog">
            SHIFT generates controlled distribution shifts, re-scores your model under each one and ranks the conditions it fails, with the statistics to back every finding.
          </motion.p>
        </div>
        <BreakingSignal />
      </section>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
        <div className="min-w-0 space-y-4 sm:space-y-6">
          <Panel delay={0.1}>
            <PanelHead title="1 · Choose a model to stress" hint="Start with a bundled example, or bring your own dataset and trained model." />
            <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
              {Object.entries(meta.examples).map(([k, ex]) => (
                <Spotlight key={k} active={source === k} onClick={() => setSource(k)} className="p-4">
                  <FlaskConical className="size-4 text-acid" />
                  <div className="mt-3 text-sm font-medium text-snow">{ex.title}</div>
                  <div className="mt-1 text-xs leading-relaxed text-fog">{ex.blurb}</div>
                  <div className="mt-3 text-[10px] uppercase tracking-[0.14em] text-fog/80">{ex.task}</div>
                </Spotlight>
              ))}
              <Spotlight active={upload} onClick={() => setSource("upload")} className="p-4">
                <FileUp className="size-4 text-iris" />
                <div className="mt-3 text-sm font-medium text-snow">Your own</div>
                <div className="mt-1 text-xs leading-relaxed text-fog">CSV or Parquet, plus a scikit-learn, torch.export or TorchScript model.</div>
                <div className="mt-3 text-[10px] uppercase tracking-[0.14em] text-fog/80">upload</div>
              </Spotlight>
            </div>
            <AnimatePresence initial={false}>
              {upload && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                  <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
                    <Drop label="Evaluation dataset" accept=".csv,.parquet" file={data} onFile={(f) => { setData(f); setTarget(""); }} icon={<Database className="size-4" />} />
                    <Drop label="Trained model" accept=".joblib,.pkl,.pickle,.pt2,.pt,.pth" file={model} onFile={setModel} icon={<Sparkles className="size-4" />} />
                    {pickle && (
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-fail/30 bg-fail/5 p-3 text-xs text-mist">
                        <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="mt-0.5 accent-[var(--color-acid)]" />
                        <span><span className="flex items-center gap-1.5 font-medium text-fail"><ShieldAlert className="size-3.5" />Pickle files can run code</span>{meta.trust_warning} I trust this file.</span>
                      </label>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Panel>

          <Panel delay={0.18}>
            <PanelHead title="2 · Dataset profile" hint="Read straight from the file: types, balance, quality and leakage checks." right={columns.length > 0 && (
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="w-full rounded-md border border-line-2 bg-ink px-2 py-1.5 text-xs text-mist sm:w-auto" aria-label="Target column">
                {columns.map((c) => <option key={c} value={c}>target: {c}</option>)}
              </select>)} />
            <div className="p-4 sm:p-5">
              {err && <div className="rounded-lg border border-fail/30 bg-fail/5 px-3 py-2 text-xs text-fail">{err}</div>}
              {!prof && !err && <div className="h-24 rounded-xl shimmer" />}
              {prof && <ProfileView key={`${source}-${prof.target}`} p={prof} />}
            </div>
          </Panel>
        </div>

        <Panel delay={0.26} className="self-start lg:sticky lg:top-24">
          <PanelHead title="3 · Stress configuration" hint="Every scenario is seeded and reproducible." />
          <div className="space-y-6 p-4 sm:p-5">
            <div>
              <div className="mb-2 flex items-baseline justify-between text-xs"><span className="text-mist">Scenario families</span><button className="text-fog hover:text-acid" onClick={() => setFamilies(families.length === meta.families.length ? [] : meta.families)}>{families.length === meta.families.length ? "Clear" : "All"}</button></div>
              <div className="flex flex-wrap gap-2">{meta.families.map((f) => <Chip key={f} on={families.includes(f)} onClick={() => toggle(families, setFamilies, f)}>{label(f)}</Chip>)}</div>
            </div>
            <div>
              <div className="mb-2 text-xs text-mist">Severity</div>
              <div className="flex gap-2">{meta.levels.map((l) => <Chip key={l} on={levels.includes(l)} onClick={() => toggle(levels, setLevels, l)}>{l}</Chip>)}</div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <label className="text-xs text-mist">Seed<input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} className="num mt-2 w-full rounded-md border border-line-2 bg-ink px-3 py-2 text-sm text-snow focus:border-acid/60 focus:outline-none" /></label>
              <label className="text-xs text-mist">Permutation repeats <span className="num text-acid">{repeats}</span>
                <input type="range" min={1} max={10} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} className="mt-4 w-full accent-[var(--color-acid)]" /></label>
            </div>
            <Button onClick={run} disabled={!ready} className="w-full py-3">Run stress test <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Button>
            <p className="text-center text-[11px] text-fog">Scenarios marked synthetic perturb the evaluation data; observed ones use real structure in it.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
