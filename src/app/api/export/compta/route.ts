import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/http";
import { accountingCsv, accountingRows } from "@/datahub/export/accounting";
import { localDateKey, periodOf, zonedMidnight } from "@/lib/dates";
import { audit } from "@/repositories/audit";

export const runtime = "nodejs";

/** Export comptable CSV d'un mois : GET /api/export/compta?mois=2026-12 (mois en cours par défaut). */
export async function GET(req: Request) {
  const guard = await requireApiUser("export");
  if ("response" in guard) return guard.response;
  const raw = new URL(req.url).searchParams.get("mois") ?? localDateKey(new Date()).slice(0, 7);
  const m = /^(\d{4})-(\d{2})$/.exec(raw);
  const month = m ? Number(m[2]) : 0;
  if (!m || month < 1 || month > 12) return NextResponse.json({ error: "Mois invalide (format AAAA-MM)" }, { status: 400 });
  const period = periodOf("month", zonedMidnight(Number(m[1]), month, 1));
  const rows = await accountingRows(guard.userId, period.start, period.end);
  await audit(guard.userId, "data.exported", { metadata: { entity: "comptabilite", month: raw, rows: rows.length } });
  return new NextResponse(accountingCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nolhan-os-compta-${raw}.csv"`, "Cache-Control": "no-store" },
  });
}
