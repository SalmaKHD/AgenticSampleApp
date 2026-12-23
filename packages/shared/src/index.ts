import { z } from "zod";

export const USER_ROLE = {
  ADMIN: "admin",
  AGENT: "agent",
} as const;

export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];
export const USER_ROLE_VALUES = [USER_ROLE.ADMIN, USER_ROLE.AGENT] as const;
export const userRoleSchema = z.enum(USER_ROLE_VALUES);

export const TICKET_STATUSES = ["open", "resolved", "closed"] as const;
export const TICKET_CATEGORIES = ["general", "technical", "refund"] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const ticketStatusSchema = z.enum(TICKET_STATUSES);
export const ticketCategorySchema = z.enum(TICKET_CATEGORIES);

/** Allowed status transitions. Reopening a ticket is always possible. */
export const TICKET_STATUS_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  open: ["resolved", "closed"],
  resolved: ["closed", "open"],
  closed: ["open"],
};

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return from === to || TICKET_STATUS_TRANSITIONS[from].includes(to);
}

export const createTicketSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.email().max(320),
});

export const updateTicketSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    category: ticketCategorySchema.nullable().optional(),
    assignedToUserId: z.string().nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "At least one field must be provided",
  });

export const createMessageSchema = z.object({
  body: z.string().trim().min(1).max(10_000),
});

export const createAgentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(320),
  password: z.string().min(8).max(128),
});

export type CreateTicketInput = z.infer<typeof createTicketSchema>;
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
export type CreateAgentInput = z.infer<typeof createAgentSchema>;

export interface TicketMessage {
  id: string;
  ticketId: string;
  direction: "inbound" | "outbound";
  body: string;
  authorUserId: string | null;
  authorName: string | null;
  createdAt: string;
}

export interface Ticket {
  id: string;
  subject: string;
  body: string;
  customerName: string;
  customerEmail: string;
  status: TicketStatus;
  category: TicketCategory | null;
  assignedToUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketWithMessages extends Ticket {
  messages: TicketMessage[];
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export type TicketFilters = {
  status?: TicketStatus;
  category?: TicketCategory;
  assignedToUserId?: string;
};
