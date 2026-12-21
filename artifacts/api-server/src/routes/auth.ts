import { Router, type IRouter, type Request, type Response } from "express";
import { clearAdminSessionCookie, hasValidAdminSession, isSameOriginRequest, setAdminSessionCookie, verifyAdminPassword } from "../lib/admin-session";

const router: IRouter = Router();
const MAX_FAILED_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function rateLimitResponse(req: Request, res: Response): boolean {
  const key = clientKey(req);
  const attempt = failedAttempts.get(key);
  if (!attempt || attempt.resetAt <= Date.now() || attempt.count < MAX_FAILED_ATTEMPTS) return false;

  res.setHeader("Retry-After", Math.max(1, Math.ceil((attempt.resetAt - Date.now()) / 1000)));
  res.status(429).json({ error: "Too many attempts. Try again later." });
  return true;
}

function recordFailedAttempt(req: Request): boolean {
  const key = clientKey(req);
  const now = Date.now();
  const current = failedAttempts.get(key);
  const attempt = !current || current.resetAt <= now
    ? { count: 1, resetAt: now + ATTEMPT_WINDOW_MS }
    : { ...current, count: current.count + 1 };
  failedAttempts.set(key, attempt);

  if (failedAttempts.size > 1000) {
    for (const [entryKey, entry] of failedAttempts) {
      if (entry.resetAt <= now) failedAttempts.delete(entryKey);
    }
  }
  return attempt.count >= MAX_FAILED_ATTEMPTS;
}

router.get("/admin/auth/session", (req, res): void => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ authenticated: hasValidAdminSession(req) });
});

router.post("/admin/auth/login", (req, res, next): void => {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ error: "This request could not be verified." });
    return;
  }
  next();
}, (req, res): void => {
  res.setHeader("Cache-Control", "no-store");
  if (rateLimitResponse(req, res)) return;

  const configured = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 12 && process.env.SESSION_SECRET);
  if (!configured) {
    res.status(503).json({ error: "Admin password sign-in is not configured." });
    return;
  }

  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!verifyAdminPassword(password)) {
    const locked = recordFailedAttempt(req);
    if (locked) {
      res.setHeader("Retry-After", Math.ceil(ATTEMPT_WINDOW_MS / 1000));
      res.status(429).json({ error: "Too many attempts. Try again later." });
      return;
    }
    res.status(401).json({ error: "The password is incorrect." });
    return;
  }

  failedAttempts.delete(clientKey(req));
  if (!setAdminSessionCookie(req, res)) {
    res.status(503).json({ error: "Admin password sign-in is not configured." });
    return;
  }
  res.json({ authenticated: true });
});

router.post("/admin/auth/logout", (req, res): void => {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ error: "This request could not be verified." });
    return;
  }
  clearAdminSessionCookie(req, res);
  res.status(204).end();
});

export default router;
