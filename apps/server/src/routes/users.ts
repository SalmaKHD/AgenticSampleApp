import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { listAgents } from "../services/users";

export const usersRouter = Router();

usersRouter.get("/", requireAuth, async (_req, res) => {
  res.json(await listAgents());
});
