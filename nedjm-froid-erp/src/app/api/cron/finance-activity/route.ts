import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { algiersDateIso } from "@/lib/finance/work-activity";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * End-of-day finance activity snapshot.
 * Schedule: 23:05 UTC ≈ 00:05 Africa/Algiers → freeze the day that just ended.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "Tâche planifiée non configurée (CRON_SECRET absent)." },
      { status: 503 },
    );
  }
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: "Non autorisé." }, { status: 401 });
  }

  let client;
  try {
    client = createServiceClient();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Client serveur non configuré." },
      { status: 503 },
    );
  }

  // Close stale sessions first, then snapshot yesterday (Algiers calendar).
  await client.rpc("fin_work_close_stale", { p_uid: null });
  const today = algiersDateIso();
  const yesterday = (() => {
    const [y, m, d] = today.split("-").map(Number);
    const dt = new Date(Date.UTC(y!, m! - 1, d!));
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
  })();

  const { data, error } = await client.rpc("fin_work_build_daily_report", {
    p_day: yesterday,
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  const payload = data as { users?: unknown[]; work_date?: string } | null;
  return NextResponse.json(
    {
      ok: true,
      work_date: payload?.work_date ?? yesterday,
      users: Array.isArray(payload?.users) ? payload.users.length : 0,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
