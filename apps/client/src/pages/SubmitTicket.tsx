import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import type { CreateTicketInput, Ticket } from "@ticket/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { apiFetch } from "../lib/api";

const emptyForm: CreateTicketInput = {
  subject: "",
  body: "",
  customerName: "",
  customerEmail: "",
};

export function SubmitTicket() {
  const [form, setForm] = useState<CreateTicketInput>(emptyForm);
  const [created, setCreated] = useState<Ticket | null>(null);

  const createMutation = useMutation({
    mutationFn: (input: CreateTicketInput) =>
      apiFetch<Ticket>("/api/tickets", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: (ticket) => {
      setCreated(ticket);
      setForm(emptyForm);
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    createMutation.mutate(form);
  };

  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <Link
          to="/"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "-ml-2",
          )}
        >
          Back to dashboard
        </Link>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-2xl font-semibold tracking-tight">
              Submit a ticket
            </CardTitle>
            <CardDescription>
              Tell us what happened and an agent will get back to you.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {created ? (
              <div className="space-y-4">
                <Alert className="border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <AlertDescription className="text-emerald-800 dark:text-emerald-200">
                    Ticket received. We'll reply to{" "}
                    <span className="font-medium">{created.customerEmail}</span>.
                  </AlertDescription>
                </Alert>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" onClick={() => setCreated(null)}>
                    Submit another ticket
                  </Button>
                  <Link
                    to="/"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Go to dashboard
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="customer-name">Your name</Label>
                  <Input
                    id="customer-name"
                    required
                    value={form.customerName}
                    onChange={(event) =>
                      setForm({ ...form, customerName: event.target.value })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="customer-email">Email</Label>
                  <Input
                    id="customer-email"
                    type="email"
                    required
                    value={form.customerEmail}
                    onChange={(event) =>
                      setForm({ ...form, customerEmail: event.target.value })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="subject">Subject</Label>
                  <Input
                    id="subject"
                    required
                    value={form.subject}
                    onChange={(event) =>
                      setForm({ ...form, subject: event.target.value })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="body">What can we help with?</Label>
                  <Textarea
                    id="body"
                    required
                    rows={6}
                    value={form.body}
                    onChange={(event) =>
                      setForm({ ...form, body: event.target.value })
                    }
                  />
                </div>

                {createMutation.isError ? (
                  <Alert variant="destructive">
                    <AlertDescription>
                      {createMutation.error.message}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Submitting…" : "Submit ticket"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
