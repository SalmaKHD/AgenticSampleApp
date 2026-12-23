import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { authClient } from "../lib/auth-client";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const location = useLocation();

  if (isPending) {
    return <p className="p-8 text-sm text-slate-500">Loading…</p>;
  }

  if (!data) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();

  if (isPending) {
    return <p className="p-8 text-sm text-slate-500">Loading…</p>;
  }

  if (data?.user.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
