import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AdminPage } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CARD, HELPERS, type HelpRow } from "@/lib/admin";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

function Message({ m }: { m: HelpRow }) {
  const qc = useQueryClient();
  const [reply, setReply] = useState("");
  const send = useMutation({
    mutationFn: () => apiPost(`/admin/help/${m.id}`, { reply: reply.trim() }),
    onSuccess: () => toast.success("Answer sent"),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });
  return (
    <section data-testid="help-row" className={cn(CARD, "space-y-3 p-4")}>
      <p className="flex flex-wrap justify-between gap-2 text-sm"><Link to={`/admin/customers/${encodeURIComponent(m.user_id)}`} className="font-semibold text-sky-300 underline">{m.name}</Link><span className="text-slate-400">{formatDeparture(m.created_at)}</span></p>
      <p className="break-words whitespace-pre-wrap text-white">{m.text}</p>
      {m.reply ? (
        <div className="rounded-xl bg-slate-900 p-3"><p className="break-words whitespace-pre-wrap text-slate-100">{m.reply}</p><p className="text-sm break-all text-slate-400">{m.replied_by}</p></div>
      ) : (
        <>
          <Textarea data-testid="help-reply" aria-label={`Answer for ${m.name}`} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1000} placeholder="Write your answer" className="min-h-20 border-slate-600 bg-slate-900 text-base" />
          <Button data-testid="help-send" disabled={send.isPending || reply.trim().length < 2} onClick={() => send.mutate()} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500 md:w-48">Send answer</Button>
        </>
      )}
    </section>
  );
}

export default function Help() {
  const [params, setParams] = useSearchParams();
  const closed = params.get("closed") === "1";
  const q = useQuery({ queryKey: ["admin", "help", closed], queryFn: () => apiGet<HelpRow[]>(`/admin/help?closed=${closed}`), refetchInterval: 30_000 });
  return (
    <AdminPage title="Help messages" roles={HELPERS} testId="help-messages-page">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1 md:max-w-md">
        {([[false, "New"], [true, "Answered"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={closed === v} data-testid={`help-${label.toLowerCase()}`} onClick={() => setParams(v ? { closed: "1" } : {}, { replace: true })} className={cn("min-h-11 rounded-lg font-semibold", closed === v ? "bg-sky-600 text-white" : "text-slate-300")}>{label}</button>
        ))}
      </div>
      {q.isError && <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load messages")}</p>}
      {q.data?.length === 0 && <p className={cn(CARD, "p-4 text-sm text-slate-200")}>{closed ? "Nothing answered yet." : "Nobody is waiting. Good."}</p>}
      {q.data?.map((m) => <Message key={m.id} m={m} />)}
    </AdminPage>
  );
}
