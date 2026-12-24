import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "../lib/auth-client";

function RouteLoading() {
  return (
    <div className="space-y-3 p-8" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-4 w-24" />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const location = useLocation();

  if (isPending) {
    return <RouteLoading />;
  }

  if (!data) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const mustChangePassword = (
    data.user as { mustChangePassword?: boolean }
  ).mustChangePassword;

  if (mustChangePassword && location.pathname !== "/change-password") {
    return <Navigate to="/change-password" replace />;
  }

  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();

  if (isPending) {
    return <RouteLoading />;
  }

  if (data?.user.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
