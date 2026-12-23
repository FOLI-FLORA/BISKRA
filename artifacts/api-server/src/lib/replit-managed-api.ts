import { createHash } from "node:crypto";
import { Router, type Request as ExpressRequest, type IRouter } from "express";
import worker, { CatalogLock } from "../../../../services/foli-flora-worker/src/index";
import { transactFirebaseNode } from "../../../../services/foli-flora-worker/src/firebase";
import type { DurableObjectNamespace, Env } from "../../../../services/foli-flora-worker/src/types";

const ADMIN_LOGIN_LIMIT = 8;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

type RateRecord = { count: number; resetAt: number };
type RateLimiterResult = {
  status: number;
  body: { limited: boolean; retryAfter?: number } | null;
};
type Stub = { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };

function asRequest(input: RequestInfo | URL, init?: RequestInit): Request {
  return input instanceof Request ? input : new Request(input, init);
}

function makeNamespace(getStub: (id: string) => Stub): DurableObjectNamespace {
  return {
    idFromName: (name) => name,
    get: (id) => getStub(String(id)),
  };
}

function isRateRecord(value: unknown): value is RateRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<RateRecord>;
  return Number.isSafeInteger(record.count) && typeof record.resetAt === "number";
}

async function rateLimiterResponse(env: Env, id: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = asRequest(input, init);
  const mode = new URL(request.url).pathname.split("/").pop();
  if (mode !== "check" && mode !== "failed" && mode !== "clear") {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const key = createHash("sha256").update(id || "unknown").digest("hex");
  const output = await transactFirebaseNode<RateLimiterResult>(env, `_adminRateLimits/${key}`, (value) => {
    const now = Date.now();
    const current = isRateRecord(value) && value.resetAt > now
      ? value
      : { count: 0, resetAt: now + ADMIN_LOGIN_WINDOW_MS };
    if (mode === "check") {
      const limited = current.count >= ADMIN_LOGIN_LIMIT;
      return {
        next: current,
        result: {
          status: limited ? 429 : 200,
          body: limited
            ? { limited: true, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) }
            : { limited: false },
        },
      };
    }
    if (mode === "failed") {
      const updated = { ...current, count: current.count + 1 };
      return {
        next: updated,
        result: { status: 200, body: { limited: updated.count >= ADMIN_LOGIN_LIMIT } },
      };
    }
    return { next: null, result: { status: 204, body: null } };
  });

  return output.status === 204
    ? new Response(null, { status: 204 })
    : Response.json(output.body, { status: output.status });
}

const env: Env = {
  JSONBIN_BIN_ID: process.env.JSONBIN_BIN_ID ?? "",
  JSONBIN_MASTER_KEY: process.env.JSONBIN_MASTER_KEY ?? "",
  JSONBIN_ACCESS_KEY: process.env.JSONBIN_ACCESS_KEY ?? "",
  FIREBASE_DATABASE_URL: process.env.FIREBASE_DATABASE_URL ?? "",
  FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  FIREBASE_SERVICE_ACCOUNT_EMAIL: process.env.FIREBASE_SERVICE_ACCOUNT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? "",
  SESSION_SECRET: process.env.SESSION_SECRET ?? "",
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME ?? "",
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY ?? "",
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET ?? "",
  PUBLIC_SITE_ORIGIN: process.env.PUBLIC_SITE_ORIGIN ?? "https://foli-flora.github.io",
  DEV_PREVIEW_ORIGIN: process.env.NODE_ENV === "development" && process.env.REPLIT_DEV_DOMAIN
    ? `https://${process.env.REPLIT_DEV_DOMAIN}`
    : undefined,
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || undefined,
  SESSION_COOKIE_SAMESITE: process.env.SESSION_COOKIE_SAMESITE ?? "None",
  CATALOG_LOCK: undefined as unknown as DurableObjectNamespace,
  ADMIN_RATE_LIMITER: undefined as unknown as DurableObjectNamespace,
};

const catalogLock = new CatalogLock({}, env);
env.CATALOG_LOCK = makeNamespace(() => ({
  fetch: (input, init) => catalogLock.fetch(asRequest(input, init)),
}));
env.ADMIN_RATE_LIMITER = makeNamespace((id) => ({
  fetch: (input, init) => rateLimiterResponse(env, id, input, init),
}));

const router: IRouter = Router();
router.use(async (req: ExpressRequest, res, next): Promise<void> => {
  try {
    const proto = req.get("x-forwarded-proto")?.split(",")[0].trim() || req.protocol;
    const host = req.get("x-forwarded-host")?.split(",")[0].trim() || req.get("host");
    if (!host) {
      res.status(400).json({ error: "The request host is missing." });
      return;
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (!value || ["connection", "content-length", "host", "transfer-encoding"].includes(name)) continue;
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
    headers.set("CF-Connecting-IP", req.ip || req.socket.remoteAddress || "unknown");

    const method = req.method.toUpperCase();
    const body = ["GET", "HEAD"].includes(method) || req.body === undefined
      ? undefined
      : JSON.stringify(req.body);
    const request = new Request(`${proto}://${host}${req.originalUrl}`, { method, headers, body });
    const response = await worker.fetch(request, env);

    res.status(response.status);
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") res.setHeader(name, value);
    });
    const responseHeaders = response.headers as Headers & { getSetCookie?: () => string[] };
    const cookies = responseHeaders.getSetCookie?.();
    if (cookies?.length) res.setHeader("Set-Cookie", cookies);
    const payload = Buffer.from(await response.arrayBuffer());
    res.send(payload);
  } catch (error) {
    next(error);
  }
});

export default router;
