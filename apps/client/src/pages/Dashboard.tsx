import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type {
  Ticket,
  TicketCategory,
  TicketStatus,
} from "@ticket/shared";
import {
  TICKET_CATEGORIES,
  TICKET_STATUSES,
} from "@ticket/shared";
import { apiFetch } from "../lib/api";
import { formatDate, formatLabel } from "../lib/format";
import { CategoryBadge, StatusBadge } from "../components/Badges";

export function Dashboard() {
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [category, setCategory] = useState<TicketCategory | "">("");

  const ticketsQuery = useQuery({
    queryKey: ["tickets", status, category],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (category) params.set("category", category);
      const suffix = params.toString();
      return apiFetch<Ticket[]>(`/api/tickets${suffix ? `?${suffix}` : ""}`);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tickets</h1>
          <p className="text-sm text-slate-500">
            Every customer conversation in one queue.
          </p>
        </div>
        <Link
          to="/submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
        >
          New ticket
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="text-sm">
          <span className="mr-2 text-slate-500">Status</span>
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as TicketStatus | "")
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
          >
            <option value="">All</option>
            {TICKET_STATUSES.map((option) => (
              <option key={option} value={option}>
                {formatLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mr-2 text-slate-500">Category</span>
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as TicketCategory | "")
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
          >
            <option value="">All</option>
            {TICKET_CATEGORIES.map((option) => (
              <option key={option} value={option}>
                {formatLabel(option)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {ticketsQuery.isPending ? (
        <p className="text-sm text-slate-500">Loading tickets…</p>
      ) : ticketsQuery.isError ? (
        <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {ticketsQuery.error.message}
        </p>
      ) : ticketsQuery.data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm text-slate-500">
            No tickets match these filters.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ticketsQuery.data.map((ticket) => (
                <tr key={ticket.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      to={`/tickets/${ticket.id}`}
                      className="font-medium text-slate-900 hover:underline"
                    >
                      {ticket.subject}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {ticket.customerName}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ticket.status} />
                  </td>
                  <td className="px-4 py-3">
                    <CategoryBadge category={ticket.category} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {formatDate(ticket.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
