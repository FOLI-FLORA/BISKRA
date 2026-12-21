import type { NextFunction, Request, Response } from "express";
import { hasValidAdminSession, isSameOriginRequest } from "../lib/admin-session";

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!hasValidAdminSession(req)) {
    res.status(401).json({ error: "Sign in to manage this store." });
    return;
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !isSameOriginRequest(req)) {
    res.status(403).json({ error: "This request could not be verified." });
    return;
  }
  next();
}
