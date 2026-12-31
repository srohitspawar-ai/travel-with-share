import { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatTime } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { ChatMessage } from "@/lib/types";
import { Btn, Card, Field, Notice, Row, T } from "./ui";

/** Chat of a ride or, with `path`, of a parcel. */
export default function ChatPanel({ id, path = `/connections/${id}`, otherId, otherName, empty, warning, children }: { id: string; path?: string; otherId: string; otherName: string; empty: string; warning?: string; children?: React.ReactNode }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["messages", id], queryFn: () => apiGet<ChatMessage[]>(`${path}/messages`), refetchInterval: 5_000 });
  const send = useMutation({
    mutationFn: (t: string) => apiPost<ChatMessage>(`${path}/messages`, { text: t }),
    onSuccess: () => { setText(""); void qc.invalidateQueries({ queryKey: ["messages", id] }); },
    onError: (e) => toast.error(errorMessage(e, "Message not sent")),
  });
  const submit = () => { const t = text.trim(); if (t && !send.isPending) send.mutate(t); };
  return (
    <Card testID="chat-panel">
      <Row><Feather name="message-circle" size={18} color={C.sky} /><T v="h2" style={{ flex: 1 }}>{`Chat with ${otherName}`}</T></Row>
      {warning ? <Notice color={C.amber} testID="chat-warning">{warning}</Notice> : null}
      <View testID="chat-messages" style={{ gap: 8 }}>
        {q.isError ? <T v="small">Messages are unavailable right now.</T> : null}
        {q.data?.length === 0 ? <T v="small">{empty}</T> : null}
        {q.data?.slice(-30).map((m) => {
          const mine = m.sender_id !== otherId;
          return (
            <View key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%", borderRadius: 16, borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: mine ? "#0369A1" : C.card }}>
              <T color={mine ? "#fff" : C.text}>{m.text}</T>
              <T v="tiny" color={mine ? "#E0F2FE" : C.muted} style={{ textAlign: "right" }}>{formatTime(m.created_at)}</T>
            </View>
          );
        })}
      </View>
      <Row>
        <Field testID="chat-input" value={text} maxLength={1000} onChangeText={setText} onSubmitEditing={submit} returnKeyType="send" placeholder="Type a message…" style={{ flex: 1 }} />
        <Btn testID="chat-send-button" label="" accessibilityLabel="Send message" icon="send" onPress={submit} loading={send.isPending} disabled={!text.trim()} style={{ width: 52 }} />
      </Row>
      {children}
    </Card>
  );
}
