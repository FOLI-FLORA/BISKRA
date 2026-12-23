import type { Env } from "./types";

const COOKIE_NAME = "foli_admin_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const FAILED_ATTEMPT_LIMIT = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

type AuthRateLimiter = {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> };
};

type AuthEnv = Env & { ADMIN_RATE_LIMITER?: AuthRateLimiter };
type RateRecord = { count: number; resetAt: number };

interface DurableStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}
interface RateState {
  storage: DurableStorage;
}

export class AdminLoginRateLimiter {
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly state: RateState) {}

  fetch(request: Request): Promise<Response> {
    const operation = this.queue.then(async () => {
      const mode = new URL(request.url).pathname.split("/").pop();
      const now = Date.now();
      const current = await this.state.storage.get<RateRecord>("attempts");
      const record = current && current.resetAt > now ? current : { count: 0, resetAt: now + ATTEMPT_WINDOW_MS };
      if (mode === "check") {
        if (record.count >= FAILED_ATTEMPT_LIMIT) {
          return Response.json(
            { limited: true, retryAfter: Math.max(1, Math.ceil((record.resetAt - now) / 1000)) },
            { status: 429 },
          );
        }
        return Response.json({ limited: false });
      }
      if (mode === "failed") {
        const updated = { ...record, count: record.count + 1 };
        await this.state.storage.put("attempts", updated);
        return Response.json({ limited: updated.count >= FAILED_ATTEMPT_LIMIT });
      }
      if (mode === "clear") {
        await this.state.storage.delete("attempts");
        return new Response(null, { status: 204 });
      }
      return Response.json({ error: "Not found." }, { status: 404 });
    });
    this.queue = operation.then(() => undefined, () => undefined);
    return operation;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function sign(payload: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function cookieAttributes(request: Request, env: AuthEnv, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const partitioned = secure ? "; Partitioned" : "";
  const sameSite = env.SESSION_COOKIE_SAMESITE === "Strict" ? "Strict" : "None";
  const domain = env.COOKIE_DOMAIN ? `; Domain=${env.COOKIE_DOMAIN}` : "";
  return `Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${secure}${partitioned}${domain}`;
}

function cookieValue(request: Request): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const equals = part.indexOf("=");
    if (equals > 0 && part.slice(0, equals).trim() === COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(equals + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sameSiteRequest(request: Request, env: AuthEnv): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowedOrigins = [env.PUBLIC_SITE_ORIGIN, env.DEV_PREVIEW_ORIGIN].filter(Boolean);
  return allowedOrigins.some((allowedOrigin) => {
    try {
      return new URL(origin).origin === new URL(allowedOrigin!).origin;
    } catch {
      return false;
    }
  });
}

function sessionSigningSecret(env: AuthEnv): string {
  return `${env.SESSION_SECRET}:foli-admin-session-v1:${env.ADMIN_PASSWORD}`;
}

async function signedSession(request: Request, env: AuthEnv): Promise<string | null> {
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12 || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return null;
  const expires = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = new Uint8Array(24);
  crypto.getRandomValues(nonce);
  const payload = `v1.${expires}.${bytesToBase64Url(nonce)}`;
  const signature = bytesToBase64Url(await sign(payload, sessionSigningSecret(env)));
  return `${COOKIE_NAME}=${encodeURIComponent(`${payload}.${signature}`)}; ${cookieAttributes(request, env, SESSION_TTL_SECONDS)}`;
}

export async function hasValidAdminSession(request: Request, env: AuthEnv): Promise<boolean> {
  const token = cookieValue(request);
  if (!token || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12 || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return false;
  const [version, expiryText, nonce, signature, ...extra] = token.split(".");
  const expiry = Number(expiryText);
  const now = Math.floor(Date.now() / 1000);
  if (version !== "v1" || !expiryText || !nonce || !signature || extra.length
    || !Number.isSafeInteger(expiry) || expiry <= now || expiry > now + SESSION_TTL_SECONDS) return false;
  try {
    const expected = await sign(`${version}.${expiryText}.${nonce}`, sessionSigningSecret(env));
    return equalBytes(expected, decodeBase64Url(signature));
  } catch {
    return false;
  }
}

async function rateRequest(env: AuthEnv, ip: string, mode: "check" | "failed" | "clear"): Promise<Response> {
  if (!env.ADMIN_RATE_LIMITER) return Response.json({ error: "Admin rate limiting is not configured." }, { status: 503 });
  const id = env.ADMIN_RATE_LIMITER.idFromName(ip || "unknown");
  return env.ADMIN_RATE_LIMITER.get(id).fetch(`https://rate-limit.internal/${mode}`, { method: "POST" });
}

export async function handleAdminAuth(request: Request, env: AuthEnv): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/admin/auth/")) return null;

  if (path === "/api/admin/auth/session" && request.method === "GET") {
    return Response.json(
      { authenticated: await hasValidAdminSession(request, env) },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (path === "/api/admin/auth/login" && request.method === "POST") {
    if (!sameSiteRequest(request, env)) return Response.json({ error: "This request could not be verified." }, { status: 403 });
    if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12 || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
      return Response.json({ error: "Admin password sign-in is not configured." }, { status: 503 });
    }
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const check = await rateRequest(env, ip, "check");
    if (check.status === 429) {
      const result = await check.json() as { retryAfter?: number };
      return Response.json(
        { error: "Too many attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(result.retryAfter ?? 900) } },
      );
    }
    if (!check.ok) return Response.json({ error: "Admin rate limiting is not available." }, { status: 503 });
    let body: { password?: unknown };
    try {
      body = await request.json() as { password?: unknown };
    } catch {
      return Response.json({ error: "Provide a valid password." }, { status: 400 });
    }
    const candidate = typeof body.password === "string" && body.password.length <= 1024 ? body.password : "";
    const expectedDigest = await sign(env.ADMIN_PASSWORD, env.SESSION_SECRET);
    const candidateDigest = await sign(candidate, env.SESSION_SECRET);
    if (!equalBytes(expectedDigest, candidateDigest)) {
      const failed = await rateRequest(env, ip, "failed");
      if (!failed.ok) return Response.json({ error: "Admin rate limiting is not available." }, { status: 503 });
      const result = await failed.json() as { limited?: boolean };
      if (result.limited) {
        return Response.json(
          { error: "Too many attempts. Try again later." },
          { status: 429, headers: { "Retry-After": "900" } },
        );
      }
      return Response.json({ error: "The password is incorrect." }, { status: 401 });
    }
    await rateRequest(env, ip, "clear");
    const cookie = await signedSession(request, env);
    if (!cookie) return Response.json({ error: "Admin password sign-in is not configured." }, { status: 503 });
    return Response.json({ authenticated: true }, { headers: { "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }

  if (path === "/api/admin/auth/logout" && request.method === "POST") {
    if (!sameSiteRequest(request, env)) return Response.json({ error: "This request could not be verified." }, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: { "Set-Cookie": `${COOKIE_NAME}=; ${cookieAttributes(request, env, 0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT` },
    });
  }

  return Response.json({ error: "Not found." }, { status: 404 });
}
