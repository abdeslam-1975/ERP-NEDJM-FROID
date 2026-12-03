import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sendContractDigest } from "@/lib/hr/send-contract-digest";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 06:00 Africa/Algiers: one mail if any active contract ends within 30 days. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ ok: false, error: "Tâche planifiée non configurée (CRON_SECRET absent)." }, { status: 503 });
  }
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: "Non autorisé." }, { status: 401 });
  }
  let client;
  try {
    client = createServiceClient();
  } catch {
    return NextResponse.json({ ok: false, error: "Client serveur non configuré." }, { status: 503 });
  }
  const result = await sendContractDigest(client);
  if (result.error) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ ok: true, sent: result.sent, count: result.count }, { headers: { "Cache-Control": "no-store" } });
}
