import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { clsx } from "clsx";
import { useEffect, useRef, type ReactNode } from "react";

export const cx = clsx;
export const ease = [0.16, 1, 0.3, 1] as const;

/** Degradation as ink: healthy stays near-black, failures move from ochre to vermilion. */
export function stress(d: number | null | undefined): string {
  if (d == null) return "var(--color-red)";
  if (d <= 0.02) return "var(--color-moss)";
  if (d <= 0.1) return "var(--color-ochre)";
  return "var(--color-red)";
}
/** Red ink density for heatmap cells (0 = paper, 1 = full vermilion). */
export const inkDensity = (d: number) => Math.max(0, Math.min(1, d <= 0 ? 0 : 0.12 + Math.sqrt(Math.min(d, 1)) * 0.88));

export const pct = (x: number | null | undefined, digits = 0) => {
  if (x == null || !Number.isFinite(x)) return "—";
  const v = Math.abs(x * 100) < 0.5 * 10 ** -digits ? 0 : x * 100;
  return `${v.toFixed(digits)}%`;
};
export const fmt = (x: number | null | undefined, d = 3) => (x == null || !Number.isFinite(x) ? "—" : Math.abs(x) >= 100 ? x.toFixed(1) : x.toFixed(d));
export const label = (s: string) => s.replace(/_/g, " ");

/** A report section: section mark, serif title, hairline rule. No boxes. */
export function Section({ n, title, kicker, right, children, className, delay = 0 }: { n?: string; title: string; kicker?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay, ease }} className={cx("min-w-0", className)}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-ink pb-2">
        <h2 className="flex items-baseline gap-3">
          {n && <span className="num text-xs text-red">§{n}</span>}
          <span className="serif text-[1.35rem] leading-tight text-ink sm:text-2xl">{title}</span>
        </h2>
        {right}
      </header>
      {kicker && <p className="serif-text mt-2 max-w-2xl text-[15px] italic leading-relaxed text-graphite">{kicker}</p>}
      <div className="mt-4">{children}</div>
    </motion.section>
  );
}

/** Figure with numbered caption underneath, as in a printed paper. */
export function Figure({ n, caption, children, className }: { n: number; caption: ReactNode; children: ReactNode; className?: string }) {
  return (
    <figure className={cx("min-w-0", className)}>
      {children}
      <figcaption className="mt-2 text-xs leading-relaxed text-graphite"><span className="font-semibold text-ink">Fig. {n}.</span> {caption}</figcaption>
    </figure>
  );
}

export function CountUp({ value, format = (v: number) => v.toFixed(0), className }: { value: number; format?: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px 200px 0px" });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => { if (inView) { const c = animate(mv, value, { duration: 1.3, ease }); return () => c.stop(); } }, [inView, value, mv]);
  return <motion.span ref={ref} className={cx("num", className)}>{text}</motion.span>;
}

/** Ballot-style checkbox chip. */
export function Check({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="group inline-flex items-center gap-2 py-1 text-left text-[13px] text-ink-2 hover:text-ink">
      <span className={cx("grid size-4 shrink-0 place-items-center border transition-colors", on ? "border-ink bg-ink text-paper" : "border-ink-2/60 bg-card group-hover:border-ink")}>
        {on && <svg viewBox="0 0 12 12" className="size-3"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" /></svg>}
      </span>
      <span className={cx(!on && "text-graphite")}>{children}</span>
    </button>
  );
}

export function Button({ children, onClick, disabled, variant = "primary", className, type = "button" }: { children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "ghost"; className?: string; type?: "button" | "submit" }) {
  return (
    <motion.button type={type} onClick={onClick} disabled={disabled} whileTap={disabled ? undefined : { y: 1 }}
      className={cx("group relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" ? "bg-ink text-paper shadow-[3px_3px_0_var(--color-red)] hover:shadow-[4px_4px_0_var(--color-red)] hover:-translate-x-px hover:-translate-y-px transition-[transform,box-shadow]" : "border border-ink text-ink hover:bg-ink hover:text-paper", className)}>
      {children}
    </motion.button>
  );
}

export function Figure2({ label: l, children, hint, tone }: { label: string; children: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 py-3 pr-4">
      <div className="smallcaps text-graphite">{l}</div>
      <div className="num mt-1 text-3xl text-ink sm:text-4xl" style={tone ? { color: tone } : undefined}>{children}</div>
      {hint && <div className="mt-0.5 text-xs text-graphite">{hint}</div>}
    </div>
  );
}

/** Ink bar: thin baseline with a filled stroke, drawn left to right. */
export function InkBar({ value, max, color = "var(--color-ink)", delay = 0 }: { value: number; max: number; color?: string; delay?: number }) {
  const w = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div className="relative h-2.5 flex-1">
      <div className="absolute inset-x-0 top-1/2 h-px bg-rule-2" />
      <motion.div className="absolute left-0 top-0 h-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${Math.max(w * 100, value > 0 ? 1 : 0)}%` }}
        transition={{ duration: 0.9, delay, ease }} />
    </div>
  );
}
