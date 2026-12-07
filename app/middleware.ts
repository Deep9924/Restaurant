import { NextRequest, NextResponse } from "next/server";

// Frame policy (scope §20): every page refuses framing (clickjacking
// protection) EXCEPT a tenant's embed path, which exists to be iframed
// into that restaurant's own website. The relaxation is path-scoped —
// /embed/<slug> only — and never weakens any other route. nginx adds the
// same two headers at the edge; this middleware is what lets the embed
// path override them per-response (the app's headers win for /embed).

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/embed/")) {
    res.headers.set("Content-Security-Policy", "frame-ancestors *");
    res.headers.delete("X-Frame-Options");
  } else {
    res.headers.set("X-Frame-Options", "SAMEORIGIN");
    res.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
  }
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
