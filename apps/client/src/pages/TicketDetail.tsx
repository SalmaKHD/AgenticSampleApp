import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssigneeSummary,
  Ticket,
  TicketCategory,
  TicketStatus,
  TicketWithMessages,
  UpdateTicketInput,
} from "@ticket/shared";
import {
  TICKET_CATEGORIES,
  TICKET_STATUS_TRANSITIONS,
} from "@ticket/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { apiFetch } from "../lib/api";
import { formatDate, formatLabel } from "../lib/format";
import { CategoryBadge, StatusBadge } from "../components/Badges";

const categoryItems = [
  { value: "uncategorized", label: "Uncategorized" },
  ...TICKET_CATEGORIES.map((option) => ({
    value: option,
    label: formatLabel(option),
  })),
];

const auditFieldLabels: Record<string, string> = {
  status: "status",
  category: "category",
  assignedToUserId: "assignee",
};

function formatAuditValue(
  field: string,
  value: string | null,
  users: AssigneeSummary[],
): string {
  if (value === null) {
    return field === "assignedToUserId" ? "Unassigned" : "None";
  }
  if (field === "assignedToUserId") {
    return users.find((user) => user.id === value)?.name ?? value;
  }
  return formatLabel(value);
}

const backLinkClass = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "-ml-2 w-fit",
);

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
    queryFn: () => apiFetch<AssigneeSummary[]>("/api/users"),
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
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading ticket">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (ticketQuery.isError) {
    return (
      <div className="space-y-4">
        <Link to="/" className={backLinkClass}>
          Back to tickets
        </Link>
        <Alert variant="destructive">
          <AlertDescription>{ticketQuery.error.message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const ticket = ticketQuery.data;
  const statusOptions: TicketStatus[] = [
    ticket.status,
    ...TICKET_STATUS_TRANSITIONS[ticket.status],
  ];
  const statusItems = statusOptions.map((option) => ({
    value: option,
    label: formatLabel(option),
  }));
  const assigneeItems = [
    { value: "unassigned", label: "Unassigned" },
    ...(usersQuery.data ?? []).map((user) => ({
      value: user.id,
      label: `${user.name} (${user.role})`,
    })),
  ];

  const handleReply = (event: FormEvent) => {
    event.preventDefault();
    if (!reply.trim()) return;
    messageMutation.mutate(reply.trim());
  };

  return (
    <div className="space-y-6">
      <Link to="/" className={backLinkClass}>
        Back to tickets
      </Link>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                {ticket.subject}
              </CardTitle>
              <CardDescription className="mt-1">
                {ticket.customerName} · {ticket.customerEmail}
              </CardDescription>
              <p className="mt-1 text-xs text-muted-foreground">
                Created {formatDate(ticket.createdAt)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <StatusBadge status={ticket.status} />
              <CategoryBadge category={ticket.category} />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="ticket-status" className="text-muted-foreground">
                Status
              </Label>
              <Select
                items={statusItems}
                value={ticket.status}
                disabled={updateMutation.isPending}
                onValueChange={(value) =>
                  updateMutation.mutate({ status: value as TicketStatus })
                }
              >
                <SelectTrigger id="ticket-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ticket-category" className="text-muted-foreground">
                Category
              </Label>
              <Select
                items={categoryItems}
                value={ticket.category ?? "uncategorized"}
                disabled={updateMutation.isPending}
                onValueChange={(value) =>
                  updateMutation.mutate({
                    category:
                      value === "uncategorized"
                        ? null
                        : (value as TicketCategory),
                  })
                }
              >
                <SelectTrigger id="ticket-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ticket-assignee" className="text-muted-foreground">
                Assigned to
              </Label>
              <Select
                items={assigneeItems}
                value={ticket.assignedToUserId ?? "unassigned"}
                disabled={updateMutation.isPending || usersQuery.isPending}
                onValueChange={(value) =>
                  updateMutation.mutate({
                    assignedToUserId: value === "unassigned" ? null : value,
                  })
                }
              >
                <SelectTrigger id="ticket-assignee" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assigneeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {updateMutation.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{updateMutation.error.message}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Conversation
          </CardTitle>
        </CardHeader>

        <CardContent>
          <div className="space-y-3">
            {ticket.messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.direction === "outbound"
                    ? "ml-auto max-w-[80%] rounded-xl bg-primary px-4 py-3 text-sm text-primary-foreground"
                    : "mr-auto max-w-[80%] rounded-xl bg-muted px-4 py-3 text-sm text-foreground"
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

          <Separator className="my-6" />

          <form onSubmit={handleReply} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="reply">Reply</Label>
              <Textarea
                id="reply"
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                rows={4}
                placeholder="Write a reply to the customer…"
              />
            </div>

            {messageMutation.isError ? (
              <Alert variant="destructive">
                <AlertDescription>{messageMutation.error.message}</AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={messageMutation.isPending || !reply.trim()}
            >
              {messageMutation.isPending ? "Sending…" : "Send reply"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Activity
          </CardTitle>
        </CardHeader>

        <CardContent>
          {ticket.auditLog.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No changes recorded yet.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {ticket.auditLog.map((entry) => {
                const oldValue = formatAuditValue(
                  entry.field,
                  entry.oldValue,
                  usersQuery.data ?? [],
                );
                const newValue = formatAuditValue(
                  entry.field,
                  entry.newValue,
                  usersQuery.data ?? [],
                );

                return (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline justify-between gap-2"
                  >
                    <span>
                      <span className="font-medium">{entry.actorName}</span>{" "}
                      changed{" "}
                      <span className="font-medium">
                        {auditFieldLabels[entry.field] ?? entry.field}
                      </span>{" "}
                      from <span className="font-medium">{oldValue}</span> to{" "}
                      <span className="font-medium">{newValue}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(entry.createdAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
