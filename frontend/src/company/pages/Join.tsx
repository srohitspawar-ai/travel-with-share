import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClerk, useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import type { AdminMe } from "@/company/admin";
import { ApiError, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { toast } from "sonner";

/** A new employee lands here from the link the admin sent. */
export default function Join() {
  const { token } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { signOut } = useClerk();
  const email = useUser().user?.primaryEmailAddress?.emailAddress;
  const join = useMutation({
    mutationFn: () => apiPost<AdminMe>(`/admin/join/${token}`),
    onSuccess: (me) => {
      qc.setQueryData(["admin", "me"], me);
      if (me.role) toast.success(`Welcome. You are ${me.role_name}.`);
      navigate("/admin", { replace: true });
    },
  });
  const wrongEmail = join.error instanceof ApiError && join.error.status === 403;
  return (
    <div data-testid="join-page" className="mx-auto mt-8 max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center">
      <h1 className="font-heading text-2xl font-extrabold text-foreground">Join the team</h1>
      <p className="text-muted-foreground">You are signed in as <b className="break-all">{email ?? "this account"}</b>.</p>
      {join.isError && <p data-testid="join-error" className="text-sm text-(--warn)">{errorMessage(join.error)}</p>}
      {wrongEmail ? (
        <Button data-testid="join-sign-out" onClick={() => void signOut({ redirectUrl: `/support/join/${token}` })} className="h-12 w-full  text-base text-white">Sign in with another email</Button>
      ) : (
        <Button data-testid="join-button" disabled={join.isPending} onClick={() => join.mutate()} className="h-12 w-full bg-emerald-600 text-base text-white hover:bg-emerald-500">Join now</Button>
      )}
    </div>
  );
}
