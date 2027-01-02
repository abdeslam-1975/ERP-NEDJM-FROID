import { NextResponse } from "next/server";
import { stopImpersonation } from "@/lib/actions/impersonation";

/** Restores the original Super Admin session, including when the previewed account can no longer stay signed in. */
export async function GET(request: Request) {
  const result = await stopImpersonation();
  const url = new URL(result.ok ? result.data.redirectTo : "/login", request.url);
  return NextResponse.redirect(url);
}
