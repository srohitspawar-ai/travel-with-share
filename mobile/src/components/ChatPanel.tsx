import { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatTime } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { ChatMessage } from "@/lib/types";
import { Btn, Card, Field, Row, T } from "./ui";

export default function ChatPanel({ connectionId, me, otherName }: { connectionId: string; me: string; otherName: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["messages", connectionId], queryFn: () => apiGet<ChatMessage[]>(`/connections/${connectionId}/messages`), refetchInterval: 5_000 });
  const send = useMutation({
    mutationFn: (t: string) => apiPost<ChatMessage>(`/connections/${connectionId}/messages`, { text: t }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["messages", connectionId] });
    },
    onError: (e) => toast.error(errorMessage(e, "Message not sent")),
  });
  const submit = () => {
    const t = text.trim();
    if (t) send.mutate(t);
  };
  const items = (q.data ?? []).slice(-30);

  return (
    <Card testID="chat-panel">
      <Row>
        <Feather name="message-circle" size={18} color={C.sky} />
        <T v="h2">Chat with {otherName}</T>
      </Row>
      <View testID="chat-messages" style={{ gap: 8 }}>
        {q.isError ? <T v="small">Messages are unavailable right now.</T> : null}
        {q.data?.length === 0 ? <T v="small">Say hello and share pickup details — gate, pillar number, vehicle.</T> : null}
        {items.map((m) => {
          const mine = m.sender_id === me;
          return (
            <View key={m.id} testID={`chat-message-${m.id}`} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%", borderRadius: 16, borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: mine ? C.sky : C.card }}>
              {!mine ? <T v="tiny" style={{ fontWeight: "700" }}>{m.sender_name}</T> : null}
              <T color="#fff">{m.text}</T>
              <T v="tiny" color={mine ? "#E0F2FE" : C.dim} style={{ textAlign: "right" }}>{formatTime(m.created_at)}</T>
            </View>
          );
        })}
      </View>
      <Row>
        <Field testID="chat-input" value={text} maxLength={1000} onChangeText={setText} onSubmitEditing={submit} returnKeyType="send" placeholder="Type a message…" style={{ flex: 1 }} />
        <Btn testID="chat-send-button" label="" icon="send" onPress={submit} loading={send.isPending} disabled={!text.trim()} style={{ width: 48 }} />
      </Row>
    </Card>
  );
}
