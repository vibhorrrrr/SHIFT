import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { clsx } from "clsx";
import { useEffect, useRef, type ReactNode, type MouseEvent } from "react";

export const cx = clsx;
export const ease = [0.16, 1, 0.3, 1] as const;

/** Degradation -> stress colour. Healthy is calm green; worse moves through amber and orange to red. */
export function stress(d: number | null | undefined): string {
  if (d == null) return "var(--color-fail)";
  if (d <= 0.02) return "var(--color-calm)";
  if (d <= 0.1) return "var(--color-warn)";
  if (d <= 0.35) return "var(--color-hot)";
  return "var(--color-fail)";
}
export const pct = (x: number | null | undefined, digits = 0) => {
  if (x == null || !Number.isFinite(x)) return "—";
  const v = Math.abs(x * 100) < 0.5 * 10 ** -digits ? 0 : x * 100;
  return `${v.toFixed(digits)}%`;
};
export const fmt = (x: number | null | undefined, d = 3) => (x == null || !Number.isFinite(x) ? "—" : Math.abs(x) >= 100 ? x.toFixed(1) : x.toFixed(d));
export const label = (s: string) => s.replace(/_/g, " ");

export function Panel({ className, children, delay = 0 }: { className?: string; children: ReactNode; delay?: number }) {
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay, ease }} className={cx("panel min-w-0 rounded-xl", className)}>
      {children}
    </motion.section>
  );
}

export function PanelHead({ title, hint, right }: { title: string; hint?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="min-w-0"><h3 className="text-[13px] font-medium text-snow">{title}</h3>{hint && <p className="mt-0.5 text-xs leading-relaxed text-fog">{hint}</p>}</div>
      {right}
    </div>
  );
}

/** Number that counts up when it scrolls into view. */
export function CountUp({ value, format = (v: number) => v.toFixed(0), className }: { value: number; format?: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => { if (inView) { const c = animate(mv, value, { duration: 1.4, ease }); return () => c.stop(); } }, [inView, value, mv]);
  return <motion.span ref={ref} className={cx("num", className)}>{text}</motion.span>;
}

/** Card whose border lights up under the cursor. */
export function Spotlight({ className, children, onClick, active }: { className?: string; children: ReactNode; onClick?: () => void; active?: boolean }) {
  const move = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  const Tag = onClick ? motion.button : motion.div;
  return (
    <Tag type={onClick ? "button" : undefined} onMouseMove={move} onClick={onClick} whileHover={{ y: -2 }} whileTap={onClick ? { scale: 0.985 } : undefined}
      transition={{ type: "spring", stiffness: 400, damping: 30 }}
      className={cx("spotlight panel rounded-xl text-left transition-colors hover:bg-panel-2", active && "!border-acid/70 !bg-acid/[0.04]", className)}>
      {children}
    </Tag>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <motion.button type="button" onClick={onClick} whileTap={{ scale: 0.95 }} aria-pressed={on}
      className={cx("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors", on ? "border-line-2 bg-panel-2 text-snow" : "border-line text-fog hover:border-line-2 hover:text-mist")}>
      <span className={cx("grid size-3.5 place-items-center rounded-[4px] border transition-colors", on ? "border-acid bg-acid text-ink" : "border-line-2")}>
        {on && <svg viewBox="0 0 12 12" className="size-2.5"><path d="M2.5 6.2 5 8.5 9.5 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      {children}
    </motion.button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, id }: { value: T; options: readonly T[]; onChange: (v: T) => void; id: string }) {
  return (
    <div className="relative inline-flex rounded-full border border-line-2 bg-ink p-1">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)} className={cx("relative z-10 rounded-full px-4 py-1.5 text-xs capitalize transition-colors", value === o ? "text-ink" : "text-fog hover:text-mist")}>
          {value === o && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 -z-10 rounded-full bg-acid" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          {o}
        </button>
      ))}
    </div>
  );
}

export function Button({ children, onClick, disabled, variant = "primary", className, type = "button" }: { children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "ghost"; className?: string; type?: "button" | "submit" }) {
  return (
    <motion.button type={type} onClick={onClick} disabled={disabled} whileHover={disabled ? undefined : { y: -1 }} whileTap={disabled ? undefined : { scale: 0.97 }}
      className={cx("group relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" ? "bg-acid text-ink shadow-[inset_0_1px_0_rgba(255,255,255,.35)] hover:bg-[#d4fa78]" : "border border-line-2 bg-panel text-mist hover:border-fog/40 hover:bg-panel-2 hover:text-snow", className)}>
      <span className="relative inline-flex items-center gap-2">{children}</span>
    </motion.button>
  );
}

export function Stat({ label, children, hint, tone }: { label: string; children: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 px-4 py-4 sm:px-5">
      <div className="text-[11px] uppercase tracking-[0.12em] text-fog">{label}</div>
      <div className="mt-2 text-2xl font-medium text-snow sm:text-3xl" style={tone ? { color: tone } : undefined}>{children}</div>
      {hint && <div className="mt-1 text-xs text-fog">{hint}</div>}
    </div>
  );
}
