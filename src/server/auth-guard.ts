import crypto from "node:crypto";
import type { MiddlewareHandler } from "hono";

const WIPE_PATH = "/api/database/wipe";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isLoopbackHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return true;
  const hostname = hostHeader.replace(/:\d+$/, "").toLowerCase();
  return LOOPBACK_HOSTS.has(hostname);
}

function isLoopbackOriginHeader(originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  try {
    const parsed = new URL(originHeader);
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isSameOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  return !originHeader || URL.parse(originHeader)?.host === hostHeader?.toLowerCase();
}

function hasTunnelOrProxyHeaders(headers: Headers): boolean {
  return (
    headers.has("cf-connecting-ip") ||
    headers.has("x-forwarded-for") ||
    headers.has("forwarded") ||
    headers.has("tailscale-user-login")
  );
}

export function createAuthGuard(options: { captureToken?: string }): MiddlewareHandler {
  return async (c, next) => {
    const path = c.req.path;
    const token = options.captureToken ?? process.env.AGATHA_CAPTURE_TOKEN ?? "";
    const authHeader = c.req.header("authorization") ?? "";
    const providedToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    const isTokenValid = token.length >= 8 && timingSafeEqualString(providedToken, token);

    // POST /api/capture ALWAYS requires a valid bearer token (even from 127.0.0.1 via local tunnels)
    if (path === "/api/capture") {
      if (!isTokenValid) {
        return c.json(
          { error: "UNAUTHORIZED", message: "Valid Bearer token required for /api/capture" },
          401,
        );
      }
      await next();
      return;
    }

    // Any request arriving via proxy/tunnel headers or non-loopback Host/Origin requires bearer auth
    const isProxied = hasTunnelOrProxyHeaders(c.req.raw.headers);
    const loopbackHost = isLoopbackHostHeader(c.req.header("host"));
    const loopbackOrigin = isLoopbackOriginHeader(c.req.header("origin"));

    if (isProxied || !loopbackHost || !loopbackOrigin) {
      if (!isTokenValid || path === WIPE_PATH) {
        return c.json(
          {
            error: "FORBIDDEN",
            message: "Remote or proxied requests require a valid Bearer token",
          },
          403,
        );
      }
    }

    if (path === WIPE_PATH && !isSameOrigin(c.req.header("origin"), c.req.header("host"))) {
      return c.json({ error: "FORBIDDEN", message: "Only Agatha itself can erase its data" }, 403);
    }

    await next();
  };
}
