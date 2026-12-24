import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "@ticket/shared";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    if (
      (session.user as { mustChangePassword?: boolean }).mustChangePassword ===
      true
    ) {
      res.status(403).json({
        error: "Password change required",
        code: "PASSWORD_CHANGE_REQUIRED",
      });
      return;
    }

    const impersonatedBy = (
      session.session as { impersonatedBy?: string | null }
    ).impersonatedBy;
    if (
      impersonatedBy &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase())
    ) {
      res.status(403).json({
        error: "Impersonation sessions cannot perform write actions",
        code: "IMPERSONATION_WRITE_FORBIDDEN",
      });
      return;
    }

    res.locals.session = session;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const session = res.locals.session as
      | { user: { role?: string | null } }
      | undefined;
    const role = session?.user.role as UserRole | undefined;

    if (!role || !roles.includes(role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    next();
  };
}
