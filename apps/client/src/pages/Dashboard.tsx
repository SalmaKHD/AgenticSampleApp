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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch } from "../lib/api";
import { formatDate, formatLabel } from "../lib/format";
import { CategoryBadge, StatusBadge } from "../components/Badges";

const statusFilterItems = [
  { value: "all", label: "All" },
  ...TICKET_STATUSES.map((option) => ({
    value: option,
    label: formatLabel(option),
  })),
];

const categoryFilterItems = [
  { value: "all", label: "All" },
  ...TICKET_CATEGORIES.map((option) => ({
    value: option,
    label: formatLabel(option),
  })),
];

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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Tickets
          </h1>
          <p className="text-sm text-muted-foreground">
            Every customer conversation in one queue.
          </p>
        </div>
        <Link to="/submit" className={buttonVariants({ size: "lg" })}>
          New ticket
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="status-filter" className="text-muted-foreground">
            Status
          </Label>
          <Select
            items={statusFilterItems}
            value={status || "all"}
            onValueChange={(value) =>
              setStatus(
                value === "all" ? "" : (value as TicketStatus),
              )
            }
          >
            <SelectTrigger id="status-filter" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusFilterItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="category-filter" className="text-muted-foreground">
            Category
          </Label>
          <Select
            items={categoryFilterItems}
            value={category || "all"}
            onValueChange={(value) =>
              setCategory(
                value === "all" ? "" : (value as TicketCategory),
              )
            }
          >
            <SelectTrigger id="category-filter" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categoryFilterItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {ticketsQuery.isPending ? (
        <div
          className="space-y-2"
          aria-busy="true"
          aria-label="Loading tickets"
        >
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      ) : ticketsQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{ticketsQuery.error.message}</AlertDescription>
        </Alert>
      ) : ticketsQuery.data.length === 0 ? (
        <Card className="border border-dashed border-border ring-0">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No tickets match these filters.
          </CardContent>
        </Card>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                    Subject
                  </TableHead>
                  <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                    Customer
                  </TableHead>
                  <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                    Status
                  </TableHead>
                  <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                    Category
                  </TableHead>
                  <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                    Created
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ticketsQuery.data.map((ticket) => (
                  <TableRow key={ticket.id}>
                    <TableCell className="px-4 py-3">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="font-medium text-foreground hover:underline"
                      >
                        {ticket.subject}
                      </Link>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-muted-foreground">
                      {ticket.customerName}
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <StatusBadge status={ticket.status} />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <CategoryBadge category={ticket.category} />
                    </TableCell>
                    <TableCell className="px-4 py-3 text-muted-foreground">
                      {formatDate(ticket.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
