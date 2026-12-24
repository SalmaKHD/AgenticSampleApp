import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateAgentInput, UserSummary } from "@ticket/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

const emptyForm: CreateAgentInput = { name: "", email: "", password: "" };

export function Agents() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CreateAgentInput>(emptyForm);

  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: () => apiFetch<UserSummary[]>("/api/agents"),
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateAgentInput) =>
      apiFetch<UserSummary>("/api/agents", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      setForm(emptyForm);
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    createMutation.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Agents
        </h1>
        <p className="text-sm text-muted-foreground">
          Create accounts for the people who will answer tickets.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="py-0">
          <CardContent className="px-0">
            {agentsQuery.isPending ? (
              <div
                className="space-y-3 p-4"
                aria-busy="true"
                aria-label="Loading agents"
              >
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : agentsQuery.isError ? (
              <div className="p-4">
                <Alert variant="destructive">
                  <AlertDescription>
                    {agentsQuery.error.message}
                  </AlertDescription>
                </Alert>
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                      Name
                    </TableHead>
                    <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                      Email
                    </TableHead>
                    <TableHead className="px-4 text-xs uppercase tracking-wide text-muted-foreground">
                      Role
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {agentsQuery.data.map((agent) => (
                    <TableRow key={agent.id}>
                      <TableCell className="px-4 py-3 font-medium">
                        {agent.name}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-muted-foreground">
                        {agent.email}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-muted-foreground">
                        {agent.role ?? "agent"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <form onSubmit={handleSubmit}>
          <Card>
            <CardHeader>
              <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                New agent
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="agent-name">Name</Label>
                <Input
                  id="agent-name"
                  required
                  value={form.name}
                  onChange={(event) =>
                    setForm({ ...form, name: event.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="agent-email">Email</Label>
                <Input
                  id="agent-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(event) =>
                    setForm({ ...form, email: event.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="agent-password">Temporary password</Label>
                <Input
                  id="agent-password"
                  type="password"
                  required
                  minLength={12}
                  value={form.password}
                  onChange={(event) =>
                    setForm({ ...form, password: event.target.value })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  At least 12 characters with 3 of: lowercase, uppercase,
                  numbers, symbols. The agent must change it on first sign-in.
                </p>
              </div>

              {createMutation.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {createMutation.error.message}
                  </AlertDescription>
                </Alert>
              ) : null}
            </CardContent>

            <CardFooter>
              <Button
                type="submit"
                disabled={createMutation.isPending}
                className="w-full"
              >
                {createMutation.isPending ? "Creating…" : "Create agent"}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </div>
    </div>
  );
}
