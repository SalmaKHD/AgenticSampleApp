import { useState } from "react";
import { Link } from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { passwordSchema } from "@ticket/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { authClient } from "../lib/auth-client";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export function ChangePassword() {
  const [updated, setUpdated] = useState(false);
  const session = authClient.useSession();
  const mustChangePassword =
    (session.data?.user as { mustChangePassword?: boolean } | undefined)
      ?.mustChangePassword === true;
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (values: ChangePasswordValues) => {
    clearErrors("root.server");
    setUpdated(false);

    try {
      const result = await authClient.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: true,
      });

      if (result.error) {
        setError("root.server", {
          type: "server",
          message: result.error.message ?? "Could not update password",
        });
        return;
      }

      reset();
      setUpdated(true);
      await session.refetch?.();
    } catch {
      setError("root.server", {
        type: "server",
        message: "Could not update password. Please try again.",
      });
    }
  };

  const fieldError = (message?: string) =>
    message ? (
      <p role="alert" className="text-xs text-destructive">
        {message}
      </p>
    ) : null;

  return (
    <div className="max-w-md">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Change password</CardTitle>
          <CardDescription>
            Update your password. Other sessions will be signed out.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="current-password">Current password</Label>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                aria-invalid={errors.currentPassword ? true : undefined}
                {...register("currentPassword")}
              />
              {fieldError(errors.currentPassword?.message)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={errors.newPassword ? true : undefined}
                {...register("newPassword")}
              />
              <p className="text-xs text-muted-foreground">
                At least 12 characters with 3 of: lowercase, uppercase, numbers,
                symbols.
              </p>
              {fieldError(errors.newPassword?.message)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={errors.confirmPassword ? true : undefined}
                {...register("confirmPassword")}
              />
              {fieldError(errors.confirmPassword?.message)}
            </div>

            {mustChangePassword ? (
              <Alert>
                <AlertDescription>
                  Your account uses a temporary password. You must change it
                  before continuing.
                </AlertDescription>
              </Alert>
            ) : null}

            {errors.root?.server ? (
              <Alert variant="destructive">
                <AlertDescription>{errors.root.server.message}</AlertDescription>
              </Alert>
            ) : null}

            {updated ? (
              <Alert className="border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                <AlertDescription className="text-emerald-800 dark:text-emerald-200">
                  Password updated. Other sessions have been signed out.
                </AlertDescription>
              </Alert>
            ) : null}

            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting ? "Updating…" : "Update password"}
            </Button>
          </form>
        </CardContent>

        {!mustChangePassword || updated ? (
          <CardFooter>
            <Link
              to="/"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "px-0",
              )}
            >
              Back to tickets
            </Link>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}
