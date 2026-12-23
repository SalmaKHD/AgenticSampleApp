import { Router } from "express";
import { createAgentSchema, USER_ROLE } from "@ticket/shared";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  createAgent,
  DuplicateEmailError,
  listAgents,
} from "../services/users";

export const agentsRouter = Router();

agentsRouter.get("/", requireAuth, requireRole(USER_ROLE.ADMIN), async (_req, res) => {
  res.json(await listAgents());
});

agentsRouter.post("/", requireAuth, requireRole(USER_ROLE.ADMIN), async (req, res) => {
  const parsed = createAgentSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  try {
    const agent = await createAgent(parsed.data);
    res.status(201).json(agent);
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
});
