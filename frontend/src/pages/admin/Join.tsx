import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClerk, useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { ROLES, type AdminMe } from "@/lib/admin";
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
      if (me.role) toast.success(`Welcome. You are ${ROLES[me.role].title}.`);
      navigate("/admin", { replace: true });
    },
  });
  const wrongEmail = join.error instanceof ApiError && join.error.status === 403;
  return (
    <div data-testid="join-page" className="mx-auto mt-8 max-w-md space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6 text-center">
      <h1 className="font-heading text-2xl font-extrabold text-white">Join the team</h1>
      <p className="text-slate-200">You are signed in as <b className="break-all">{email ?? "this account"}</b>.</p>
      {join.isError && <p data-testid="join-error" className="text-sm text-amber-200">{errorMessage(join.error)}</p>}
      {wrongEmail ? (
        <Button data-testid="join-sign-out" onClick={() => void signOut({ redirectUrl: `/support/join/${token}` })} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Sign in with another email</Button>
      ) : (
        <Button data-testid="join-button" disabled={join.isPending} onClick={() => join.mutate()} className="h-12 w-full bg-emerald-600 text-base text-white hover:bg-emerald-500">Join now</Button>
      )}
    </div>
  );
}
