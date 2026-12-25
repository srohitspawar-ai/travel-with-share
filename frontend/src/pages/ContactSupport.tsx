import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";

interface MyHelp {
  id: string;
  text: string;
  created_at: string;
  reply: string | null;
}

export default function ContactSupport() {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["my-help"], queryFn: () => apiGet<MyHelp[]>("/support/messages"), refetchInterval: 30_000 });
  const send = useMutation({
    mutationFn: () => apiPost("/support/messages", { text: text.trim() }),
    onSuccess: () => {
      setText("");
      toast.success("Sent. We will answer here.");
      void qc.invalidateQueries({ queryKey: ["my-help"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-4" data-testid="contact-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">Contact support</h1>
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
        <Textarea data-testid="contact-text" aria-label="What is the problem?" placeholder="What is the problem?" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} className="min-h-28 border-slate-600 bg-slate-900 text-base" />
        <Button data-testid="contact-send" disabled={send.isPending || text.trim().length < 5} onClick={() => send.mutate()} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Send</Button>
        <p className="text-sm text-amber-200">In danger or hurt? Do not wait here. <a href="tel:112" className="font-bold underline">Call 112</a>.</p>
      </section>
      {q.isError && <p className="text-sm text-rose-300">Could not load your messages.</p>}
      {q.data?.map((m) => (
        <section key={m.id} data-testid="contact-message" className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <p className="break-words whitespace-pre-wrap text-white">{m.text}</p>
          <p className="text-sm text-slate-400">{formatDeparture(m.created_at)}</p>
          {m.reply ? <p className="rounded-xl bg-sky-500/10 p-3 break-words whitespace-pre-wrap text-sky-100"><b>Support:</b> {m.reply}</p> : <p className="text-sm text-amber-300">Waiting for our answer</p>}
        </section>
      ))}
    </div>
  );
}
