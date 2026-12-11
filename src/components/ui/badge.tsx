import clsx from "clsx";
import { CONFIDENCE_LABEL, CONNECTION_STATUS_LABEL } from "@/lib/labels";

type Tone = "neutral" | "gold" | "ok" | "warn" | "bad";
const TONES: Record<Tone, string> = {
  neutral: "border-line-2 text-soft",
  gold: "border-gold/40 text-gold bg-gold-soft",
  ok: "border-ok/40 text-ok",
  warn: "border-warn/40 text-warn",
  bad: "border-bad/40 text-bad",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** Marqueur obligatoire des données de démonstration. */
export function DemoBadge() {
  return (
    <Badge tone="warn" title="Donnée de démonstration — pas une donnée réelle">
      DEMO
    </Badge>
  );
}

const CONNECTION_TONE: Record<string, Tone> = { CONNECTED: "ok", CONNECTED_IMPORT: "ok", DISCONNECTED: "neutral", SYNCING: "gold", PARTIAL: "warn", ERROR: "bad", CONFIGURATION_REQUIRED: "warn" };

export function ConnectionBadge({ status }: { status: string }) {
  return <Badge tone={CONNECTION_TONE[status] ?? "warn"}>{CONNECTION_STATUS_LABEL[status] ?? CONNECTION_STATUS_LABEL.CONFIGURATION_REQUIRED}</Badge>;
}

const CONF: Record<string, Tone> = { HIGH: "ok", MEDIUM: "gold", LOW: "warn", UNKNOWN: "neutral" };
export function ConfidenceBadge({ level, prefix = "Confiance" }: { level: string; prefix?: string }) {
  const label = CONFIDENCE_LABEL[level] ?? CONFIDENCE_LABEL.UNKNOWN;
  return <Badge tone={CONF[level] ?? "neutral"}>{prefix} {label}</Badge>;
}
