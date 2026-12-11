import clsx from "clsx";
import { formatPercent } from "@/lib/money";

export function Delta({ value, invert = false }: { value: number | null | undefined; invert?: boolean }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="text-xs text-mute">—</span>;
  const positive = invert ? value < 0 : value > 0;
  const neutral = Math.abs(value) < 0.005;
  return (
    <span className={clsx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", neutral ? "bg-ink-3 text-mute" : positive ? "bg-ok/12 text-ok" : "bg-bad/12 text-bad")}>
      {value > 0 ? "▲" : value < 0 ? "▼" : "•"} {formatPercent(Math.abs(value))}
    </span>
  );
}

export function Stat({ label, value, delta, hint, className }: { label: string; value: React.ReactNode; delta?: number | null; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("min-w-0", className)}>
      <div className="label truncate">{label}</div>
      <div className="mt-1.5 truncate text-[26px] font-semibold tracking-tight tabular-nums md:text-[30px]">{value}</div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
        {delta !== undefined ? <Delta value={delta} /> : null}
        {hint}
      </div>
    </div>
  );
}
