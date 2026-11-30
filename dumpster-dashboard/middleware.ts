import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { PREFS_INIT_SCRIPT } from "@/app/theme";
import { rateLimit, rateLimitHeaders } from "@/lib/rateLimit";

// Runs before every page and API request (see `config.matcher`):
// - tags the request and response with an x-request-id for log correlation,
// - sends signed-out visitors on staff pages to /login before any rendering
//   (pages still call requireUser()/requireAdmin() themselves),
// - rate-limits /api/v1/* per client IP,
// - sets a per-request nonce-based Content-Security-Policy.

const STAFF_PAGE = /^\/(?:$|(?:records|bins|cost|calendar|tasks|search|settings|admin)(?:\/|$))/;
const FIELD_PAGE = /^\/records\/(?:new|photo)(?:\/|$)/; // drivers sign in at /driver/login instead
const API_LIMIT = 120; // requests per minute per IP
const REQUEST_ID = /^[\w-]{8,128}$/;

let themeHash: Promise<string> | null = null;
function prefsScriptHash() {
  themeHash ??= crypto.subtle.digest("SHA-256", new TextEncoder().encode(PREFS_INIT_SCRIPT))
    .then(buf => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(buf)))}'`);
  return themeHash;
}

const TILE_HOSTS = "https://tiles.openfreemap.org https://server.arcgisonline.com";

// Next.js adds the nonce to its own inline scripts when it sees it in the
// request's CSP header. The root layout's theme script is allowed by its hash,
// so it needs no nonce. Styles keep 'unsafe-inline' because React style
// attributes, MapLibre and Chart.js set inline styles; inline styles can't run code.
async function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${await prefsScriptHash()} 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${TILE_HOSTS}`,
    "font-src 'self' data:",
    `connect-src 'self' ${TILE_HOSTS}${dev ? " ws: wss:" : ""}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

async function signedIn(req: NextRequest) {
  const token = req.cookies.get("session")?.value;
  const secret = process.env.AUTH_SECRET;
  if (!token || !secret) return !secret; // without a secret, leave it to the page to report
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const incoming = req.headers.get("x-request-id");
  const requestId = incoming && REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();

  let limitHeaders: Record<string, string> = {};
  if (pathname.startsWith("/api/v1/")) {
    const r = rateLimit(`api:${clientIp(req)}`, API_LIMIT, 60_000);
    limitHeaders = rateLimitHeaders(r);
    if (!r.ok) {
      return NextResponse.json(
        { error: "Too many requests. Try again shortly." },
        { status: 429, headers: { ...limitHeaders, "x-request-id": requestId } },
      );
    }
  }

  if (STAFF_PAGE.test(pathname) && !FIELD_PAGE.test(pathname) && !(await signedIn(req))) {
    const res = NextResponse.redirect(new URL("/login", req.url));
    res.headers.set("x-request-id", requestId);
    return res;
  }

  const nonce = btoa(crypto.randomUUID());
  const policy = await csp(nonce);
  const cspHeader = process.env.CSP_REPORT_ONLY === "1" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";

  const headers = new Headers(req.headers);
  headers.set("x-request-id", requestId);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy); // read by Next.js to nonce its scripts

  const res = NextResponse.next({ request: { headers } });
  res.headers.set("x-request-id", requestId);
  res.headers.set(cspHeader, policy);
  for (const [k, v] of Object.entries(limitHeaders)) res.headers.set(k, v);
  return res;
}

export const config = {
  // Skip build assets and files served from /public.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|svg|ico|webp|mjs|js|css|geojson|json|txt|map)$).*)"],
};
