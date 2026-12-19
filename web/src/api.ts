export type Example = { title: string; task: string; target: string; blurb: string };
export type Meta = { examples: Record<string, Example>; families: string[]; levels: string[]; trust_warning: string; hosted: boolean };
export type Profile = {
  rows: number; target: string; task: "classification" | "regression";
  kinds: { numerical: string[]; categorical: string[]; datetime: string[] };
  missing: Record<string, number>; duplicates: number; outliers: Record<string, number>;
  class_balance: Record<string, number>; leakage: { feature: string; reason: string }[]; warnings: string[];
};
export type ScenarioRow = { scenario: string; family: string; severity: string; kind: string; description: string; rows: number; degradation: number | null; error: string; [k: string]: unknown };
export type Report = {
  summary: { task: string; primary_metric: string; baseline: number; scenarios_tested: number; scenarios_failing_over_10pct: number; scenarios_that_crash_the_model: number };
  baseline: Record<string, number | { labels: string[]; matrix: number[][] }>;
  dataset_profile: Profile;
  scenarios: ScenarioRow[];
  vulnerable_subgroups: { column: string; group: string; rows: number; gap: number; [k: string]: number | string }[];
  feature_sensitivity: { feature: string; permutation_degradation: number; permutation_std: number; noise_degradation: number | null }[];
  statistical_findings: {
    synthetic_covariate_shift: Shift; observed_shift: Shift | null;
    concept_shift_experiment: { feature: string; affected_rows: number; change: string; metric: string; before: number; after: number; degradation: number; note: string } | null;
    calibration: { ece: number; brier?: number; bins: { bin: string; count: number; confidence: number; accuracy: number }[] } | null;
    confidence_under_shift: { scenario: string; mean_confidence: number; accuracy: number; overconfidence: number }[];
    counterfactuals: { feature: string; share_changed: number; median_std_needed: number | null }[];
  };
  mitigations: string[];
  reproducibility: Record<string, unknown> & { seed: number; dataset_sha256: string; timings_seconds: Record<string, number> };
  notes: string[];
};
export type Shift = { features: { feature: string; test: string; statistic: number; p_value: number; p_adjusted: number; psi: number | null; shifted: boolean }[]; domain_auc: number | null; shifted_features: string[]; compared_with?: string; kind?: string };
export type Job = { id: string; status: "running" | "done" | "error"; stage: string; progress: number; detail: string; error: string | null; result: Report | null; elapsed: number };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${path}`, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.detail ?? `Request failed (${r.status})`);
  return body as T;
}

export const getMeta = () => call<Meta>("/meta");
export const profile = (fd: FormData) => call<{ profile: Profile; columns: string[]; preview: Record<string, unknown>[] }>("/profile", { method: "POST", body: fd });
export type RunEvent = { type: "progress" | "heartbeat" | "result" | "error"; stage?: string; progress?: number; detail?: string; report?: Report; error?: string; elapsed: number };

/** Starts a run and reads the NDJSON stream: progress events, then the final report. */
export async function runStream(fd: FormData, onEvent: (e: RunEvent) => void): Promise<void> {
  const r = await fetch("/api/run", { method: "POST", body: fd });
  if (!r.ok || !r.body) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${r.status})`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) onEvent(JSON.parse(line));
    }
  }
}

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const downloadJson = (r: Report) => save(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }), "shift_report.json");
export async function downloadZip(r: Report) {
  const res = await fetch("/api/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) });
  if (!res.ok) throw new Error("Export failed");
  save(await res.blob(), "shift_report.zip");
}
