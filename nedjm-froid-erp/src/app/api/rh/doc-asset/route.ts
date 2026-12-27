import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DOC_ASSETS_BUCKET } from "@/lib/doc/custom-docs";
import { isSafeDocAssetPath } from "@/lib/doc/doc-asset-url";

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("p");
  if (!isSafeDocAssetPath(path)) {
    return NextResponse.json({ error: "Fichier invalide." }, { status: 400 });
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Session requise." }, { status: 401 });

  const { data, error } = await supabase.storage.from(DOC_ASSETS_BUCKET).download(path);
  if (error || !data) {
    return NextResponse.json({ error: "Fichier introuvable ou accès refusé." }, { status: 404 });
  }
  const ext = path.split(".").pop()?.toLowerCase();
  const mime =
    ext === "woff2"
      ? "font/woff2"
      : ext === "woff"
        ? "font/woff"
        : ext === "ttf"
          ? "font/ttf"
          : ext === "otf"
            ? "font/otf"
            : ext === "png"
              ? "image/png"
              : ext === "webp"
                ? "image/webp"
                : "image/jpeg";
  return new NextResponse(await data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
