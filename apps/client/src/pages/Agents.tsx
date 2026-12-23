import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateAgentInput, UserSummary } from "@ticket/shared";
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
        <h1 className="text-2xl font-semibold tracking-tight">Agents</h1>
        <p className="text-sm text-slate-500">
          Create accounts for the people who will answer tickets.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {agentsQuery.isPending ? (
            <p className="p-6 text-sm text-slate-500">Loading agents…</p>
          ) : agentsQuery.isError ? (
            <p className="p-6 text-sm text-rose-700">
              {agentsQuery.error.message}
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agentsQuery.data.map((agent) => (
                  <tr key={agent.id}>
                    <td className="px-4 py-3 font-medium">{agent.name}</td>
                    <td className="px-4 py-3 text-slate-600">{agent.email}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {agent.role ?? "agent"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            New agent
          </h2>

          <label className="block text-sm">
            <span className="font-medium">Name</span>
            <input
              required
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              required
              value={form.email}
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block text-sm">
            <span className="font-medium">Temporary password</span>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(event) =>
                setForm({ ...form, password: event.target.value })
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
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60"
          >
            {createMutation.isPending ? "Creating…" : "Create agent"}
          </button>
        </form>
      </div>
    </div>
  );
}
