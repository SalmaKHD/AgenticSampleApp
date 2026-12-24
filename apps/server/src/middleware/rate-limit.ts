import type { NextFunction, Request, Response } from "express";
import { lt, sql } from "drizzle-orm";
import { db } from "../db";
import { ticketRateLimit } from "../db/tickets";
import { env } from "../env";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  name?: string;
}

/**
 * Database-backed fixed-window limiter so limits survive restarts and are
 * shared across server instances. Rows are pruned opportunistically.
 * Only active in production; development and test requests pass through.
 */
export function rateLimit({
  windowMs,
  max,
  message = "Too many requests. Please try again later.",
  name = "default",
}: RateLimitOptions) {
  if (env.NODE_ENV !== "production") {
    return (_req: Request, _res: Response, next: NextFunction) => {
      next();
    };
  }

  let lastSweep = 0;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const now = Date.now();
      const windowStart = now - windowMs;
      const identifier = req.ip ?? req.socket.remoteAddress ?? "unknown";
      const key = `${name}:${identifier}`;

      const [row] = await db
        .insert(ticketRateLimit)
        .values({ key, count: 1, lastRequest: now })
        .onConflictDoUpdate({
          target: ticketRateLimit.key,
          set: {
            count: sql`case when ${ticketRateLimit.lastRequest} <= ${windowStart} then 1 else ${ticketRateLimit.count} + 1 end`,
            lastRequest: sql`case when ${ticketRateLimit.lastRequest} <= ${windowStart} then ${now} else ${ticketRateLimit.lastRequest} end`,
          },
        })
        .returning({
          count: ticketRateLimit.count,
          lastRequest: ticketRateLimit.lastRequest,
        });

      if (now - lastSweep >= windowMs) {
        lastSweep = now;
        void db
          .delete(ticketRateLimit)
          .where(lt(ticketRateLimit.lastRequest, now - windowMs * 2))
          .catch((error) =>
            console.error("Failed to prune rate limit rows:", error),
          );
      }

      if (!row) {
        next();
        return;
      }

      if (row.count > max) {
        res.setHeader(
          "Retry-After",
          String(
            Math.max(
              1,
              Math.ceil((row.lastRequest + windowMs - now) / 1000),
            ),
          ),
        );
        res.status(429).json({ error: message });
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
