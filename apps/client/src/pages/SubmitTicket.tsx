import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import type { CreateTicketInput, Ticket } from "@ticket/shared";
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
        <Link to="/" className="text-sm text-slate-600 underline">
          Back to dashboard
        </Link>

        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight">
            Submit a ticket
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tell us what happened and an agent will get back to you.
          </p>

          {created ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                Ticket received. We'll reply to{" "}
                <span className="font-medium">{created.customerEmail}</span>.
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setCreated(null)}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
                >
                  Submit another ticket
                </button>
                <Link
                  to="/"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Go to dashboard
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <label className="block text-sm">
                <span className="font-medium">Your name</span>
                <input
                  required
                  value={form.customerName}
                  onChange={(event) =>
                    setForm({ ...form, customerName: event.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium">Email</span>
                <input
                  type="email"
                  required
                  value={form.customerEmail}
                  onChange={(event) =>
                    setForm({ ...form, customerEmail: event.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium">Subject</span>
                <input
                  required
                  value={form.subject}
                  onChange={(event) =>
                    setForm({ ...form, subject: event.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium">What can we help with?</span>
                <textarea
                  required
                  rows={6}
                  value={form.body}
                  onChange={(event) =>
                    setForm({ ...form, body: event.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              {createMutation.isError ? (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {createMutation.error.message}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={createMutation.isPending}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60"
              >
                {createMutation.isPending ? "Submitting…" : "Submit ticket"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
