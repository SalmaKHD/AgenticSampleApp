import { Router } from "express";
import { USER_ROLE } from "@ticket/shared";
import { requireAuth, requireRole } from "../middleware/auth";
import { listAssignees } from "../services/users";

export const usersRouter = Router();

usersRouter.get(
  "/",
  requireAuth,
  requireRole(USER_ROLE.ADMIN, USER_ROLE.AGENT),
  async (_req, res) => {
    res.json(await listAssignees());
  },
);
