import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Ticket,
  TicketCategory,
  TicketStatus,
  TicketWithMessages,
  UpdateTicketInput,
  UserSummary,
} from "@ticket/shared";
import {
  TICKET_CATEGORIES,
  TICKET_STATUS_TRANSITIONS,
} from "@ticket/shared";
import { apiFetch } from "../lib/api";
import { formatDate, formatLabel } from "../lib/format";
import { CategoryBadge, StatusBadge } from "../components/Badges";

export function TicketDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [reply, setReply] = useState("");

  const ticketQuery = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => apiFetch<TicketWithMessages>(`/api/tickets/${id}`),
    enabled: Boolean(id),
  });

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => apiFetch<UserSummary[]>("/api/users"),
  });

  const updateMutation = useMutation({
    mutationFn: (patch: UpdateTicketInput) =>
      apiFetch<Ticket>(`/api/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ticket", id] });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
    },
  });

  const messageMutation = useMutation({
    mutationFn: (body: string) =>
      apiFetch(`/api/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      setReply("");
      queryClient.invalidateQueries({ queryKey: ["ticket", id] });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
    },
  });

  if (ticketQuery.isPending) {
    return <p className="text-sm text-slate-500">Loading ticket…</p>;
  }

  if (ticketQuery.isError) {
    return (
      <div className="space-y-4">
        <Link to="/" className="text-sm text-slate-600 underline">
          Back to tickets
        </Link>
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {ticketQuery.error.message}
        </p>
      </div>
    );
  }

  const ticket = ticketQuery.data;
  const statusOptions: TicketStatus[] = [
    ticket.status,
    ...TICKET_STATUS_TRANSITIONS[ticket.status],
  ];

  const handleReply = (event: FormEvent) => {
    event.preventDefault();
    if (!reply.trim()) return;
    messageMutation.mutate(reply.trim());
  };

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-slate-600 underline">
        Back to tickets
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {ticket.subject}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {ticket.customerName} · {ticket.customerEmail}
            </p>
            <p className="text-xs text-slate-400">
              Created {formatDate(ticket.createdAt)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge status={ticket.status} />
            <CategoryBadge category={ticket.category} />
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label className="text-sm">
            <span className="font-medium text-slate-700">Status</span>
            <select
              value={ticket.status}
              disabled={updateMutation.isPending}
              onChange={(event) =>
                updateMutation.mutate({
                  status: event.target.value as TicketStatus,
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {statusOptions.map((option) => (
                <option key={option} value={option}>
                  {formatLabel(option)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="font-medium text-slate-700">Category</span>
            <select
              value={ticket.category ?? ""}
              disabled={updateMutation.isPending}
              onChange={(event) =>
                updateMutation.mutate({
                  category:
                    event.target.value === ""
                      ? null
                      : (event.target.value as TicketCategory),
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">Uncategorized</option>
              {TICKET_CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {formatLabel(option)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="font-medium text-slate-700">Assigned to</span>
            <select
              value={ticket.assignedToUserId ?? ""}
              disabled={updateMutation.isPending || usersQuery.isPending}
              onChange={(event) =>
                updateMutation.mutate({
                  assignedToUserId: event.target.value || null,
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">Unassigned</option>
              {(usersQuery.data ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({user.role})
                </option>
              ))}
            </select>
          </label>
        </div>

        {updateMutation.isError ? (
          <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {updateMutation.error.message}
          </p>
        ) : null}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Conversation
        </h2>

        <div className="mt-4 space-y-3">
          {ticket.messages.map((message) => (
            <div
              key={message.id}
              className={
                message.direction === "outbound"
                  ? "ml-auto max-w-[80%] rounded-xl bg-slate-900 px-4 py-3 text-sm text-white"
                  : "mr-auto max-w-[80%] rounded-xl bg-slate-100 px-4 py-3 text-sm"
              }
            >
              <p className="text-xs opacity-70">
                {message.authorName ?? "Unknown"} ·{" "}
                {formatDate(message.createdAt)}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{message.body}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleReply} className="mt-6 space-y-3">
          <textarea
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            rows={4}
            placeholder="Write a reply to the customer…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />

          {messageMutation.isError ? (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {messageMutation.error.message}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={messageMutation.isPending || !reply.trim()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60"
          >
            {messageMutation.isPending ? "Sending…" : "Send reply"}
          </button>
        </form>
      </div>
    </div>
  );
}
