import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";

export default function ReportBlock({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const send = useMutation({
    mutationFn: (block: boolean) => apiPost(`/connections/${connectionId}/report`, { reason, block }),
    onSuccess: (_, block) => {
      setOpen(false);
      setReason("");
      if (!block) return void toast.success("Report sent");
      qc.invalidateQueries();
      toast.success(`${otherName} is blocked`);
      navigate("/requests");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send")),
  });
  if (!open)
    return (
      <button type="button" data-testid="report-open" onClick={() => setOpen(true)} className="mx-auto flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200">
        <Flag className="size-3.5" /> Report or block {otherName}
      </button>
    );
  return (
    <section data-testid="report-panel" className="space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
      <Input data-testid="report-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="What happened?" className="h-11 border-slate-700 bg-slate-900" />
      <div className="grid grid-cols-2 gap-2">
        <Button data-testid="report-send" variant="outline" disabled={!reason.trim() || send.isPending} onClick={() => send.mutate(false)} className="h-11 border-slate-700">Send report</Button>
        <Button data-testid="report-block" disabled={send.isPending} onClick={() => send.mutate(true)} className="h-11 bg-rose-600 text-white hover:bg-rose-500">Block</Button>
      </div>
      <p className="text-xs text-slate-400">Block cancels any ride between you, and you will no longer see each other.</p>
      <button type="button" data-testid="report-close" onClick={() => setOpen(false)} className="text-xs text-slate-400 underline">Close</button>
    </section>
  );
}
