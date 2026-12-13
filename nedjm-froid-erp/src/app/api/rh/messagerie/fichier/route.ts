import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DM_BUCKET } from "@/lib/hr/messagerie";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !UUID.test(id)) {
    return NextResponse.json({ error: "Fichier invalide." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent("/rh/messagerie")}`, request.url));
  }

  const { data, error } = await supabase.rpc("hr_dm_attachment", { p_message: id });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row?.storage_path) {
    return NextResponse.json({ error: "Fichier introuvable ou accès refusé." }, { status: 404 });
  }

  const file = await supabase.storage.from(DM_BUCKET).download(row.storage_path);
  if (file.error || !file.data) {
    return NextResponse.json({ error: "Fichier introuvable ou accès refusé." }, { status: 404 });
  }

  const mime = typeof row.mime_type === "string" ? row.mime_type : "application/octet-stream";
  const filename = String(row.file_name ?? "piece").replace(/["\r\n]/g, "");
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_") || "piece";
  return new NextResponse(await file.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
