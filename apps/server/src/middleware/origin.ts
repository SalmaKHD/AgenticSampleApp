import type { NextFunction, Request, Response } from "express";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Rejects state-changing requests that do not come from a trusted browser origin.
 */
export function requireTrustedOrigin(trustedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const origin = req.headers.origin;
    if (!origin || !trustedOrigins.includes(origin)) {
      res.status(403).json({ error: "Untrusted origin" });
      return;
    }

    next();
  };
}
