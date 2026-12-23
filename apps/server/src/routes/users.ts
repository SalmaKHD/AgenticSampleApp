import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { listAgents } from "../services/users";

export const usersRouter = Router();

usersRouter.get(
  "/",
  requireAuth,
  requireRole("admin", "agent"),
  async (_req, res) => {
    res.json(await listAgents());
  },
);
