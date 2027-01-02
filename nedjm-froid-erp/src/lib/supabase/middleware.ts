import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readImpersonation } from "@/lib/auth/impersonation-cookie";

const PASSWORD_RESET_PATH = "/compte/changer-mot-de-passe";

/** Request path forwarded to server components (AppShell blocks the routes hidden in Paramètres → Interface). */
export const PATHNAME_HEADER = "x-nf-pathname";

function forward(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = forward(request);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    // Fail closed in production if Supabase env is missing
    if (process.env.NODE_ENV === "production") {
      const pathname = request.nextUrl.pathname;
      if (
        pathname !== "/login" &&
        !pathname.startsWith("/_next") &&
        !pathname.startsWith("/favicon")
      ) {
        return new NextResponse(
          "Configuration serveur incomplète (Supabase).",
          { status: 503 },
        );
      }
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = forward(request);
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  let user: { id: string } | null = null;
  try {
    const auth = await supabase.auth.getUser();
    user = auth.data.user;
  } catch {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;
  const isLogin = pathname === "/login";
  const isPasswordReset = pathname === PASSWORD_RESET_PATH;
  const isPublicAsset =
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".");
  // Scheduled routes have no user session; each one checks CRON_SECRET itself.
  const isCron = pathname.startsWith("/api/cron/");

  if (isPublicAsset || isCron) {
    return supabaseResponse;
  }

  // A login redirect is an HTML response. A server action then fails in the browser
  // as "the server did not respond", and the contract is never confirmed in the list.
  const isServerAction = request.headers.has("next-action");

  if (!user && !isLogin) {
    if (isServerAction) {
      return new NextResponse("Session expirée. Rechargez la page et reconnectez-vous.", {
        status: 401,
        headers: { "content-type": "text/plain" },
      });
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (user) {
    let profile: { must_reset_password: boolean; status: string } | null =
      null;
    try {
      const result = await supabase
        .from("sys_users")
        .select("must_reset_password, status")
        .eq("id", user.id)
        .maybeSingle();
      if (result.error) {
        return supabaseResponse;
      }
      profile = result.data;
    } catch {
      return supabaseResponse;
    }

    const preview = readImpersonation({
      get(name) {
        const value = request.cookies.get(name)?.value;
        return value ? { value } : undefined;
      },
    });
    const impersonating = Boolean(preview && preview.targetId === user.id);
    const mustReset = Boolean(profile?.must_reset_password) && !impersonating;
    const inactive = profile != null && profile.status !== "ACTIVE";

    if (impersonating && inactive && !isLogin) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/impersonation/retour";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (inactive && !isLogin) {
      await supabase.auth.signOut();
      if (isServerAction) {
        return new NextResponse("Compte inactif. Reconnectez-vous.", {
          status: 401,
          headers: { "content-type": "text/plain" },
        });
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/login";
      redirectUrl.searchParams.set("error", "inactive");
      return NextResponse.redirect(redirectUrl);
    }

    if (mustReset && !isPasswordReset) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = PASSWORD_RESET_PATH;
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (isLogin) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = mustReset ? PASSWORD_RESET_PATH : "/";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (impersonating && isPasswordReset) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (!mustReset && isPasswordReset) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}
