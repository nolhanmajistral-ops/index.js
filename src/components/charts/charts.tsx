"use client";

import { useId } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS } from "@/lib/theme";
import { useTheme } from "@/components/layout/theme-switcher";

/**
 * Graphiques mono-série : pas de légende (le titre nomme la série), barres ≤ 24px à extrémité arrondie,
 * courbe 2px avec aire en dégradé, grille hairline, infobulle au survol, texte en tokens neutres (jamais la couleur
 * de série). Couleur de série par thème (validée dataviz sur la surface du thème).
 */
function useChartColors() {
  return CHART_COLORS[useTheme()];
}

export interface Point {
  label: string;
  value: number | null;
}

function TooltipBox({ active, payload, label, format }: { active?: boolean; payload?: { value: number }[]; label?: string; format: (v: number) => string }) {
  if (!active || !payload?.length || payload[0]?.value === null || payload[0]?.value === undefined) return null;
  return (
    <div className="rounded-xl border border-line-2 bg-ink-2 px-3 py-2 text-xs shadow-xl">
      <div className="text-mute">{label}</div>
      <div className="mt-0.5 font-medium tabular-nums text-bone">{format(payload[0].value)}</div>
    </div>
  );
}

const fmtAxis = (v: number) => new Intl.NumberFormat("fr-CH", { notation: v >= 10000 ? "compact" : "standard" }).format(v);

export function BarSeries({ data, format = (v) => fmtAxis(v), height = 200 }: { data: Point[]; format?: (v: number) => string; height?: number }) {
  const c = useChartColors();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} tickFormatter={fmtAxis} width={48} />
          <Tooltip cursor={{ fill: c.grid }} content={<TooltipBox format={format} />} />
          <Bar dataKey="value" fill={c.series} maxBarSize={24} radius={[6, 6, 0, 0]} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineSeries({ data, format = (v) => fmtAxis(v), height = 200 }: { data: Point[]; format?: (v: number) => string; height?: number }) {
  const c = useChartColors();
  const gid = `area-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.series} stopOpacity={0.35} />
              <stop offset="100%" stopColor={c.series} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} tickFormatter={fmtAxis} width={48} domain={["auto", "auto"]} />
          <Tooltip cursor={{ stroke: c.axis, strokeWidth: 1 }} content={<TooltipBox format={format} />} />
          <Area type="monotone" dataKey="value" stroke={c.series} strokeWidth={2} fill={`url(#${gid})`} connectNulls dot={{ r: 4, fill: c.series, stroke: c.surface, strokeWidth: 2 }} activeDot={{ r: 6, fill: c.series, stroke: c.surface, strokeWidth: 2 }} animationDuration={900} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
