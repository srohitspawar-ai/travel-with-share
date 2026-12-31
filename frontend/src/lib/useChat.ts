import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { ChatMessage, ChatState } from "@/lib/types";


export interface Outgoing { id: string; text: string; created_at: string; failed?: string }

/** A live chat. One question to the server stays open until there is news, so messages arrive at once.
 *  It rests while nobody looks: then nothing is marked as seen either. */
export function useChat(path: string) {
  const qc = useQueryClient();
  const [state, setState] = useState<ChatState | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [closed, setClosed] = useState<string | null>(null); // the server's reason
  const [offline, setOffline] = useState(false);
  const looking = useLooking();
  const version = useRef("");

  useEffect(() => {
    if (!looking) return;
    const stop = new AbortController();
    const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const show = (s: ChatState) => {
      version.current = s.version;
      setState(s);
      const there = new Set(s.items.map((m) => m.id));
      setOutgoing((o) => (o.some((m) => there.has(m.id)) ? o.filter((m) => !there.has(m.id)) : o));
      setOffline(false);
      // The next question tells the server that these are on the screen; then the bell can forget them.
      setTimeout(() => void qc.invalidateQueries({ queryKey: ["notifications"] }), 800);
    };
    void (async () => {
      while (!stop.signal.aborted) {
        try {
          const s = await apiGet<ChatState>(`${path}/chat?version=${encodeURIComponent(version.current)}`, stop.signal);
          if (stop.signal.aborted) return;
          if (s.version !== version.current) show(s);
          else setOffline(false);
        } catch (e) {
          if (stop.signal.aborted) return;
          if (e instanceof ApiError && e.status === 404 && (e.body as { detail?: string } | null)?.detail === "Not Found") {
            // A server that is not updated yet: ask the old way.
            const items = await apiGet<ChatMessage[]>(`${path}/messages`, stop.signal).catch(() => null);
            if (items && !stop.signal.aborted) show({ items, seen_at: null, version: "", new: false });
            await rest(4_000);
          } else if (e instanceof ApiError && e.status < 500 && e.status !== 401) return setClosed(errorMessage(e, "This chat is closed"));
          else {
            setOffline(true);
            await rest(3_000);
          }
        }
      }
    })();
    return () => {
      stop.abort();
      void qc.invalidateQueries({ queryKey: ["chat-peek", path] }); // the box on the page behind
    };
  }, [path, looking, qc]);

  const post = async (m: Outgoing) => {
    try {
      const saved = await apiPost<ChatMessage>(`${path}/messages`, { text: m.text, id: m.id });
      setState((s) => (s && !s.items.some((x) => x.id === saved.id) ? { ...s, items: [...s.items, saved] } : s));
      setOutgoing((o) => o.filter((x) => x.id !== m.id));
    } catch (e) {
      setOutgoing((o) => o.map((x) => (x.id === m.id ? { ...x, failed: e instanceof ApiError && e.status < 500 ? errorMessage(e, "Not sent") : "Not sent. Tap to send again" } : x)));
    }
  };
  /** Shown at once; the server's answer turns it into a sent message. */
  const send = (text: string) => {
    const m = { id: newId(), text, created_at: new Date().toISOString() };
    setOutgoing((o) => [...o, m]);
    void post(m);
  };
  const again = (m: Outgoing) => {
    setOutgoing((o) => o.map((x) => (x.id === m.id ? { ...x, failed: undefined } : x)));
    void post(m);
  };
  return { state, outgoing, closed, offline, send, again };
}

/** Not every phone browser has randomUUID. */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
  return `${b.slice(0, 8)}-${b.slice(8, 12)}-${b.slice(12, 16)}-${b.slice(16, 20)}-${b.slice(20)}`;
}

function useLooking(): boolean {
  const [looking, setLooking] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const change = () => setLooking(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  return looking;
}
