import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { authClient } from "../lib/auth-client";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "inline-flex h-8 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
    isActive
      ? "bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-muted hover:text-foreground",
  );

export function Layout() {
  const { data } = authClient.useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError(null);

    try {
      const result = await authClient.signOut();

      if (result.error) {
        setSignOutError(
          result.error.message ?? "Could not sign out. Please try again.",
        );
        return;
      }

      queryClient.clear();
      navigate("/login", { replace: true });
    } catch {
      setSignOutError("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link
            to="/"
            className="text-lg font-semibold tracking-tight text-foreground"
          >
            Ticket Management
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              Tickets
            </NavLink>
            <NavLink to="/submit" className={navLinkClass}>
              New ticket
            </NavLink>
            <NavLink to="/change-password" className={navLinkClass}>
              Change password
            </NavLink>
            {data?.user.role === "admin" ? (
              <>
                <NavLink to="/agents" className={navLinkClass}>
                  Agents
                </NavLink>
                <NavLink to="/users" className={navLinkClass}>
                  Users
                </NavLink>
              </>
            ) : null}
          </nav>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium text-foreground">
                {data?.user.name}
              </p>
              <p className="text-xs text-muted-foreground">{data?.user.role}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </Button>
              {signOutError ? (
                <p role="alert" className="text-xs text-destructive">
                  {signOutError}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
