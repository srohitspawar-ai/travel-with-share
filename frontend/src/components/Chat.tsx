import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, CheckCheck, ChevronRight, Clock3, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { dayText, newDay } from "@/lib/chatText";
import type { ChatState } from "@/lib/types";
import { useChat } from "@/lib/useChat";
import { cn } from "@/lib/utils";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const Face = ({ name, small }: { name: string; small?: boolean }) => <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full bg-slate-700 font-bold text-white", small ? "size-10" : "size-11 text-lg")}>{name.slice(0, 1).toUpperCase()}</span>;

/** The box on a ride or parcel page: the newest message, and one tap to the chat. */
export function ChatCard({ path, page, name }: { path: string; page: string; name: string }) {
  const q = useQuery({ queryKey: ["chat-peek", path], queryFn: () => apiGet<ChatState>(`${path}/chat?peek=true`), refetchInterval: 10_000, retry: false });
  const last = q.data?.items[0];
  return (
    <Link to={`${page}?chat=1`} data-testid="chat-open" className="flex min-h-16 items-center gap-3 rounded-2xl border border-sky-600 bg-panel p-4 transition-colors hover:border-sky-400">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white"><MessageCircle className="size-6" /></span>
      <span className="min-w-0 flex-1"><b className="block text-white">Chat with {name}</b><span data-testid="chat-last" className="block truncate text-sm text-slate-300">{last?.text ?? "Decide the place and time"}</span></span>
      {q.data?.new && <span data-testid="chat-new" className="rounded-xl bg-rose-600 px-2 py-0.5 text-sm font-bold text-white">New</span>}
      <ChevronRight className="size-5 shrink-0 text-slate-400" />
    </Link>
  );
}

/** Keeps the page exactly as high as what is free above the keyboard. iPhones do not do this by themselves. */
function useFreeSpace() {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => setBox({ height: v.height, top: v.offsetTop });
    fit();
    v.addEventListener("resize", fit);
    v.addEventListener("scroll", fit);
    return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); };
  }, []);
  return box;
}

interface Props {
  /** The chat's address on the server. */
  path: string;
  /** The ride or parcel page behind it. */
  page: string;
  name: string;
  about: string;
  isMine: (senderId: string) => boolean;
  quick: string[];
  empty: string;
  warning?: string;
}

export default function Chat({ path, page, name, about, isMine, quick, empty, warning }: Props) {
  const navigate = useNavigate();
  const { state, outgoing, closed, offline, send, again } = useChat(path);
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const space = useFreeSpace();
  const items = state?.items ?? [];

  const count = items.length + outgoing.length;
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count, space?.height]);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    toast.dismiss(); // a message from the page before would lie over the send button
    return () => { document.body.style.overflow = before; };
  }, []);

  const back = () => ((window.history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate(page, { replace: true }));
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    send(t);
    setText("");
    input.current?.focus();
  };
  const bubble = (mine: boolean) => cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-base leading-snug", mine ? "rounded-br-md bg-sky-700 text-white" : "rounded-bl-md bg-slate-800 text-slate-100");

  return (
    <div data-testid="chat-screen" role="dialog" aria-label={`Chat with ${name}`} className="fixed inset-x-0 top-0 z-[1100] flex h-dvh flex-col bg-page" style={space ? { height: space.height, top: space.top } : undefined}>
      <header className="shrink-0 border-b border-slate-800 bg-panel">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2">
          <button type="button" data-testid="chat-back" aria-label="Back" onClick={back} className="flex size-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-slate-800"><ArrowLeft className="size-6" /></button>
          <Face name={name} small />
          <div className="min-w-0 flex-1 pl-1">
            <h1 className="truncate font-heading text-lg leading-tight font-bold text-white">{name}</h1>
            <p className="truncate text-sm text-slate-400">{about}</p>
          </div>
        </div>
      </header>

      <div ref={list} data-testid="chat-messages" aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-2 px-3 py-3">
          {warning && <p data-testid="chat-warning" className="mb-auto rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-200">{warning}</p>}
          {state && !count && <p data-testid="chat-empty" className="py-6 text-center text-slate-400">{empty}</p>}
          {!state && !closed && !offline && <p className="py-6 text-center text-slate-400">Opening the chat…</p>}
          {items.map((m, i) => {
            const mine = isMine(m.sender_id);
            const seen = !!state?.seen_at && new Date(state.seen_at) >= new Date(m.created_at);
            return (
              <Fragment key={m.id}>
                {newDay(items, i) && <p className="self-center rounded-full bg-slate-800 px-3 py-1 text-sm text-slate-300">{dayText(m.created_at)}</p>}
                <div data-testid={`chat-message-${m.id}`} data-mine={mine} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className={bubble(mine)}>
                    <span className="break-words whitespace-pre-wrap">{m.text}</span>
                    <span className={cn("float-right mt-1.5 ml-3 inline-flex items-center gap-1 text-xs", mine ? "text-sky-100" : "text-slate-400")}>
                      {clock(m.created_at)}
                      {mine && (seen ? <CheckCheck data-testid="tick-seen" aria-label="Seen" className="size-4 text-[#7DF9C1]" /> : <Check data-testid="tick-sent" aria-label="Sent" className="size-4" />)}
                    </span>
                  </div>
                </div>
              </Fragment>
            );
          })}
          {outgoing.map((m) => (
            <div key={m.id} data-testid="chat-outgoing" className="flex flex-col items-end gap-1">
              <button type="button" disabled={!m.failed} onClick={() => again(m)} className={cn(bubble(true), "text-left", m.failed && "bg-rose-600")}>
                <span className="break-words whitespace-pre-wrap">{m.text}</span>
                {!m.failed && <Clock3 aria-label="Sending" className="float-right mt-1.5 ml-3 size-3.5" />}
              </button>
              {m.failed && <p role="alert" data-testid="chat-failed" className="max-w-[80%] text-right text-sm text-rose-300">{m.failed}</p>}
            </div>
          ))}
        </div>
      </div>

      <footer className="shrink-0 bg-page pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-3xl space-y-2 px-3 pt-2 pb-3">
          {offline && <p data-testid="chat-offline" className="text-center text-sm text-amber-200">No connection. Trying again…</p>}
          {closed ? <p data-testid="chat-closed" className="py-2 text-center text-slate-300">{closed}</p> : (
            <>
              <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]" data-testid="chat-quick">
                {quick.map((t) => <button key={t} type="button" onClick={() => send(t)} className="min-h-11 shrink-0 rounded-full border border-slate-700 px-4 text-sm font-medium text-slate-200 hover:border-slate-500">{t}</button>)}
              </div>
              <div className="flex items-end gap-2">
                <textarea ref={input} data-testid="chat-input" aria-label="Type a message" rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} placeholder="Type a message" className="field-sizing-content max-h-32 min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white outline-none placeholder:text-slate-400 focus:border-sky-500" />
                <button type="button" data-testid="chat-send-button" aria-label="Send message" disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={submit} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white transition-opacity hover:bg-sky-500 disabled:opacity-40"><Send className="size-5" /></button>
              </div>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
