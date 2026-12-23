import type { TicketCategory, TicketStatus } from "@ticket/shared";
import { formatLabel } from "../lib/format";

const statusStyles: Record<TicketStatus, string> = {
  open: "bg-amber-100 text-amber-800",
  resolved: "bg-emerald-100 text-emerald-800",
  closed: "bg-slate-200 text-slate-700",
};

const categoryStyles: Record<TicketCategory, string> = {
  general: "bg-sky-100 text-sky-800",
  technical: "bg-violet-100 text-violet-800",
  refund: "bg-rose-100 text-rose-800",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyles[status]}`}
    >
      {formatLabel(status)}
    </span>
  );
}

export function CategoryBadge({ category }: { category: TicketCategory | null }) {
  if (!category) {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
        Uncategorized
      </span>
    );
  }

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${categoryStyles[category]}`}
    >
      {formatLabel(category)}
    </span>
  );
}
