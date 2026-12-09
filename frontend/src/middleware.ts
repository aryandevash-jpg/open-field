import { NextResponse, type NextRequest } from "next/server";

// Signed-in visitors skip the landing page and go straight to their feed.
// The access cookie (of_at) is only a hint here; the feed still checks it.
export function middleware(request: NextRequest) {
  if (request.cookies.has("of_at")) return NextResponse.redirect(new URL("/feed", request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/"] };
