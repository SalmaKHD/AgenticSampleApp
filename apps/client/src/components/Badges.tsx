import type { TicketCategory, TicketStatus } from "@ticket/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatLabel } from "../lib/format";

const statusStyles: Record<TicketStatus, string> = {
  open: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  resolved:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  closed: "bg-secondary text-secondary-foreground",
};

const categoryStyles: Record<TicketCategory, string> = {
  general: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  technical:
    "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  refund: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent", statusStyles[status])}
    >
      {formatLabel(status)}
    </Badge>
  );
}

export function CategoryBadge({ category }: { category: TicketCategory | null }) {
  if (!category) {
    return (
      <Badge variant="secondary" className="text-muted-foreground">
        Uncategorized
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className={cn("border-transparent", categoryStyles[category])}
    >
      {formatLabel(category)}
    </Badge>
  );
}
