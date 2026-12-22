import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useClerk } from "@clerk/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { AccountDeleted } from "@/lib/types";

export default function DeleteAccountCard() {
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const del = useMutation({
    mutationFn: () => apiPost<AccountDeleted>("/me/delete-account"),
    onSuccess: () => {
      toast.success("Your account was deleted");
      setOpen(false);
      void signOut({ redirectUrl: "/" });
    },
    onError: (e) => toast.error(errorMessage(e, "Could not delete your account")),
  });
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-testid="account-danger-card">
      <div>
        <p className="text-sm font-semibold text-white">Privacy & account</p>
        <Link to="/privacy" data-testid="privacy-policy-link" className="text-xs text-sky-400 underline">Privacy policy</Link>
      </div>
      <Button data-testid="delete-account-button" variant="ghost" className="text-rose-300 transition-colors hover:text-rose-200" onClick={() => setOpen(true)}>
        Delete my account
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="delete-account-dialog" className="border-slate-800 bg-slate-950 text-slate-200">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This cancels your open rides and requests, removes your name from past rides and messages, and deletes your login. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button data-testid="delete-account-cancel" variant="outline" className="border-slate-700" onClick={() => setOpen(false)}>Keep account</Button>
            <Button data-testid="delete-account-confirm" className="bg-rose-500 text-white hover:bg-rose-400" disabled={del.isPending} onClick={() => del.mutate()}>
              {del.isPending ? "Deleting…" : "Delete account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
