import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth";
import { env } from "./env";
import { requireTrustedOrigin } from "./middleware/origin";
import { agentsRouter } from "./routes/agents";
import { ticketsRouter } from "./routes/tickets";
import { usersRouter } from "./routes/users";

const app = express();
app.disable("x-powered-by");
// Only trust forwarded client-IP headers from explicit proxy addresses/CIDRs.
app.set("trust proxy", env.trustedProxies.length > 0 ? env.trustedProxies : false);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'",
  );
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cache-Control", "no-store");
  if (env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  next();
});

app.use(
  cors({
    origin: env.trustedOrigins,
    credentials: true,
  }),
);

// Normalize the forwarded IP header to the address Express resolved using the
// configured trust-proxy policy, so Better Auth's rate limiter/session logging
// and custom Express limiters all key on the same unspoofable client IP.
app.use("/api/auth", (req, _res, next) => {
  const clientIp = req.ip ?? req.socket.remoteAddress;
  if (clientIp) {
    req.headers["x-forwarded-for"] = clientIp;
  }
  next();
});

// Better Auth must be mounted before the JSON body parser.
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

const checkOrigin = requireTrustedOrigin(env.trustedOrigins);
app.use("/api/tickets", checkOrigin, ticketsRouter);
app.use("/api/agents", checkOrigin, agentsRouter);
app.use("/api/users", checkOrigin, usersRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(
  (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errorType =
      typeof error === "object" && error !== null && "type" in error
        ? (error as { type?: unknown }).type
        : undefined;

    if (errorType === "entity.parse.failed") {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }

    if (errorType === "entity.too.large") {
      res.status(413).json({ error: "Request body too large" });
      return;
    }

    console.error(
      "Unhandled request error:",
      error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error",
    );
    res.status(500).json({ error: "Internal server error" });
  },
);

app.listen(env.PORT, () => {
  console.log(`API listening on ${env.BETTER_AUTH_URL}`);
});
