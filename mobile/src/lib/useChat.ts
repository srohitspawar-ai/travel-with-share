import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { ChatMessage, ChatState } from "@/lib/types";
import { AppState } from "react-native";
import { randomUUID } from "expo-crypto";
import { useFocusEffect } from "expo-router";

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
    const m = { id: randomUUID(), text, created_at: new Date().toISOString() };
    setOutgoing((o) => [...o, m]);
    void post(m);
  };
  const again = (m: Outgoing) => {
    setOutgoing((o) => o.map((x) => (x.id === m.id ? { ...x, failed: undefined } : x)));
    void post(m);
  };
  return { state, outgoing, closed, offline, send, again };
}

/** The app is open and this screen is on top. */
function useLooking(): boolean {
  const [open, setOpen] = useState(AppState.currentState !== "background");
  const [onTop, setOnTop] = useState(false);
  useEffect(() => {
    const s = AppState.addEventListener("change", (now) => setOpen(now !== "background"));
    return () => s.remove();
  }, []);
  useFocusEffect(useCallback(() => { setOnTop(true); return () => setOnTop(false); }, []));
  return open && onTop;
}
