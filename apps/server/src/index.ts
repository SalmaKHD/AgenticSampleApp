import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth";
import { env } from "./env";
import { agentsRouter } from "./routes/agents";
import { ticketsRouter } from "./routes/tickets";
import { usersRouter } from "./routes/users";

const app = express();

app.use(
  cors({
    origin: env.trustedOrigins,
    credentials: true,
  }),
);

// Better Auth must be mounted before the JSON body parser.
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/tickets", ticketsRouter);
app.use("/api/agents", agentsRouter);
app.use("/api/users", usersRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(
  (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  },
);

app.listen(env.PORT, () => {
  console.log(`API listening on ${env.BETTER_AUTH_URL}`);
});
