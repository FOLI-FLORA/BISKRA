import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

const COOKIE_NAME = "foli_admin_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MIN_PASSWORD_LENGTH = 12;

function getAuthConfig(): { password: string; signingKey: Buffer } | null {
  const password = process.env.ADMIN_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!password || password.length < MIN_PASSWORD_LENGTH || !sessionSecret) return null;

  const signingKey = createHmac("sha256", sessionSecret)
    .update(`foli-admin-session-v1:${password}`)
    .digest();
  return { password, signingKey };
}

function getCookieValue(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  for (const cookie of cookieHeader.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0].trim();
  return process.env.NODE_ENV === "production" || req.secure || forwardedProto === "https";
}

function cookieOptions(req: Request, maxAge: number): string {
  const secure = isSecureRequest(req) ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function setAdminSessionCookie(req: Request, res: Response): boolean {
  const config = getAuthConfig();
  if (!config) return false;

  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = randomBytes(24).toString("base64url");
  const payload = `v1.${expiresAt}.${nonce}`;
  const signature = createHmac("sha256", config.signingKey).update(payload).digest("base64url");
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${payload}.${signature}; ${cookieOptions(req, SESSION_TTL_SECONDS)}`);
  return true;
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; ${cookieOptions(req, 0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
}

export function verifyAdminPassword(candidate: string): boolean {
  const config = getAuthConfig();
  if (!config || candidate.length > 1024) return false;

  const expectedDigest = createHmac("sha256", config.signingKey).update(config.password).digest();
  const candidateDigest = createHmac("sha256", config.signingKey).update(candidate).digest();
  return timingSafeEqual(expectedDigest, candidateDigest);
}

export function hasValidAdminSession(req: Request): boolean {
  const config = getAuthConfig();
  const token = getCookieValue(req, COOKIE_NAME);
  if (!config || !token) return false;

  const [version, expiresAtText, nonce, providedSignature, ...extra] = token.split(".");
  if (version !== "v1" || !expiresAtText || !nonce || !providedSignature || extra.length > 0) return false;

  const expiresAt = Number(expiresAtText);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + SESSION_TTL_SECONDS) return false;

  const payload = `${version}.${expiresAtText}.${nonce}`;
  const expectedSignature = createHmac("sha256", config.signingKey).update(payload).digest("base64url");
  const expectedBytes = Buffer.from(expectedSignature);
  const providedBytes = Buffer.from(providedSignature);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

export function isSameOriginRequest(req: Request): boolean {
  const origin = req.get("origin");
  const host = req.get("x-forwarded-host")?.split(",")[0].trim() || req.get("host");
  const protocol = req.get("x-forwarded-proto")?.split(",")[0].trim() || req.protocol;
  if (!origin || !host || (protocol !== "http" && protocol !== "https")) return false;

  try {
    return new URL(origin).origin === new URL(`${protocol}://${host}`).origin;
  } catch {
    return false;
  }
}
