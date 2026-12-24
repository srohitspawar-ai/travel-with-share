import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, MessageCircle, Send } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

interface Props {
  connectionId: string;
  me: string;
  otherName: string;
  /** Parcels: their own chat address, and the other person's server id. */
  path?: string;
  otherId?: string;
  empty?: string;
  /** Shown above the messages, always visible. */
  warning?: string;
  children?: React.ReactNode;
}

export default function ChatPanel({ connectionId, me, otherName, path = `/connections/${connectionId}`, otherId, empty = "Say hello and share pickup details — gate, pillar number, vehicle.", warning, children }: Props) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const q = useQuery({
    queryKey: ["messages", connectionId],
    queryFn: () => apiGet<ChatMessage[]>(`${path}/messages`),
    refetchInterval: 5_000,
  });
  const send = useMutation({
    mutationFn: (t: string) => apiPost<ChatMessage>(`${path}/messages`, { text: t }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["messages", connectionId] });
    },
    onError: (e) => toast.error(errorMessage(e, "Message not sent")),
  });
  const count = q.data?.length ?? 0;
  useEffect(() => {
    // Only the message box moves, never the whole page.
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [count]);

  const submit = () => {
    const t = text.trim();
    if (t) send.mutate(t);
  };

  return (
    <section data-testid="chat-panel" className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <h2 className="flex items-center gap-2 font-heading font-bold text-white">
        <MessageCircle className="size-5 text-sky-400" /> Chat with {otherName}
      </h2>
      {warning && <p data-testid="chat-warning" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200">{warning}</p>}
      <div ref={boxRef} data-testid="chat-messages" className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {q.isError && <p className="text-sm text-slate-400">Messages are unavailable right now.</p>}
        {q.data?.length === 0 && <p className="text-sm text-slate-400">{empty}</p>}
        {q.data?.map((m) => {
          const mine = otherId ? m.sender_id !== otherId : m.sender_id === me;
          return (
            <div key={m.id} data-testid={`chat-message-${m.id}`} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3 py-2 text-sm", mine ? "rounded-br-sm bg-sky-500 text-white" : "rounded-bl-sm bg-slate-800 text-slate-100")}>
                {!mine && <p className="text-[10px] font-semibold text-slate-400">{m.sender_name}</p>}
                <p className="break-words whitespace-pre-wrap">{m.text}</p>
                <p className={cn("text-right text-[10px]", mine ? "text-sky-100" : "text-slate-500")}>
                  {new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Input
          data-testid="chat-input"
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Type a message…"
          className="h-11 border-slate-700 bg-slate-900"
        />
        <Button data-testid="chat-send-button" onClick={submit} disabled={send.isPending || !text.trim()} className="h-11 bg-sky-500 text-white hover:bg-sky-400" aria-label="Send message">
          {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        </Button>
      </div>
      {children}
    </section>
  );
}
