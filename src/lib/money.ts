export const CURRENCY = "CHF";

/**
 * Format suisse déterministe (1'155,50) : identique sur le serveur (Node) et dans le navigateur,
 * dont les tables de formats diffèrent (Chromium groupe avec une espace fine) → pas d'erreur d'hydratation.
 */
export function formatSwiss(value: number, minFrac = 0, maxFrac = minFrac): string {
  const parts = Math.abs(value).toFixed(maxFrac).split(".");
  let dec = parts[1] ?? "";
  while (dec.length > minFrac && dec.endsWith("0")) dec = dec.slice(0, -1);
  const int = parts[0]!.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const zero = /^[0']*$/.test(int) && /^0*$/.test(dec);
  return `${value < 0 && !zero ? "-" : ""}${int}${dec ? `,${dec}` : ""}`;
}

/** Les montants sont stockés en centimes. */
export function formatCHF(cents: number | null | undefined, opts: { decimals?: boolean } = {}): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return "—";
  const value = cents / 100;
  const decimals = opts.decimals ?? !Number.isInteger(value);
  return `${formatSwiss(value, decimals ? 2 : 0)} CHF`;
}

/** Convertit "55", "55.50", "55,50", "CHF 55.-" en centimes. Renvoie null si invalide. */
export function parseMoneyToCents(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) && input >= 0 ? Math.round(input * 100) : null;
  if (typeof input !== "string") return null;
  let s = input.trim().replace(/chf|fr\.?|€|\s|'/gi, "").replace(/\.-$/, "").replace(/-$/, "");
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

export function formatNumber(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return formatSwiss(n, 0, digits);
}

export function formatPercent(ratio: number | null | undefined, digits = 0): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${formatSwiss(ratio * 100, 0, digits)} %`;
}
