import { Fragment, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { dayText, newDay } from "@/lib/chatText";
import { formatTime } from "@/lib/format";
import { C, F } from "@/lib/theme";
import type { ChatState } from "@/lib/types";
import { useChat } from "@/lib/useChat";
import { Notice, Row, T } from "./ui";

export const NewMark = () => <View testID="chat-new" style={{ backgroundColor: "#E11D48", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}><T v="tiny" color="#fff" style={{ fontFamily: F.bold }}>New</T></View>;

/** The box on a ride or parcel page: the newest message, and one tap to the chat. */
export function ChatCard({ path, page, name }: { path: string; page: string; name: string }) {
  const router = useRouter();
  const q = useQuery({ queryKey: ["chat-peek", path], queryFn: () => apiGet<ChatState>(`${path}/chat?peek=true`), refetchInterval: 10_000, retry: false });
  return (
    <Pressable testID="chat-open" accessibilityRole="button" accessibilityLabel={`Chat with ${name}`} onPress={() => router.push(`${page}?chat=1` as Href)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, borderWidth: 1, borderColor: "#0284C7", backgroundColor: C.panel, padding: 14, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#0284C7", alignItems: "center", justifyContent: "center" }}><Feather name="message-circle" size={22} color="#fff" /></View>
      <View style={{ flex: 1 }}><T v="h3">{`Chat with ${name}`}</T><T v="small" lines={1} testID="chat-last" color={C.soft}>{q.data?.items[0]?.text ?? "Decide the place and time"}</T></View>
      {q.data?.new ? <NewMark /> : null}
      <Feather name="chevron-right" size={22} color={C.muted} />
    </Pressable>
  );
}

/** Full-screen chat of a ride or a parcel. */
export default function Chat({ path, name, about, otherId, quick, empty, warning }: { path: string; name: string; about: string; otherId: string; quick: string[]; empty: string; warning?: string }) {
  const { state, outgoing, closed, offline, send, again } = useChat(path);
  const [text, setText] = useState("");
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const [top, setTop] = useState(0);
  const insets = useSafeAreaInsets();
  const items = state?.items ?? [];
  const count = items.length + outgoing.length;
  const submit = () => { const t = text.trim(); if (t) { send(t); setText(""); } };
  const bubble = (mine: boolean) => ({ maxWidth: "82%" as const, borderRadius: 18, borderBottomRightRadius: mine ? 5 : 18, borderBottomLeftRadius: mine ? 18 : 5, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: mine ? "#0369A1" : C.card, alignSelf: mine ? ("flex-end" as const) : ("flex-start" as const) });
  return (
    <View ref={box} testID="chat-screen" style={{ flex: 1, backgroundColor: C.page }} onLayout={() => box.current?.measureInWindow((_x, y) => setTop(y || 0))}>
      <Stack.Screen options={{ title: name }} />
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1 }}>
        <T v="small" lines={1} style={{ paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>{about}</T>
        <ScrollView ref={list} testID="chat-messages" keyboardShouldPersistTaps="handled" onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })} onLayout={() => list.current?.scrollToEnd({ animated: false })} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", gap: 8, padding: 12 }}>
          {warning ? <View style={{ marginBottom: "auto" }}><Notice color={C.amber} testID="chat-warning">{warning}</Notice></View> : null}
          {state && !count ? <T v="small" testID="chat-empty" style={{ textAlign: "center", paddingVertical: 20 }}>{empty}</T> : null}
          {!state && !closed && !offline ? <T v="small" style={{ textAlign: "center", paddingVertical: 20 }}>Opening the chat…</T> : null}
          {items.map((m, i) => {
            const mine = m.sender_id !== otherId;
            const seen = !!state?.seen_at && new Date(state.seen_at) >= new Date(m.created_at);
            return (
              <Fragment key={m.id}>
                {newDay(items, i) ? <View style={{ alignSelf: "center", borderRadius: 14, backgroundColor: C.card, paddingHorizontal: 12, paddingVertical: 4 }}><T v="tiny" color={C.soft}>{dayText(m.created_at)}</T></View> : null}
                <View testID={`chat-message-${mine ? "mine" : "theirs"}`} style={bubble(mine)}>
                  <T color={mine ? "#fff" : C.text} style={{ fontSize: 16, lineHeight: 22 }}>{m.text}</T>
                  <Row gap={4} style={{ alignSelf: "flex-end" }}>
                    <T v="tiny" color={mine ? "#E0F2FE" : C.muted}>{formatTime(m.created_at)}</T>
                    {mine ? <MaterialCommunityIcons testID={seen ? "tick-seen" : "tick-sent"} accessibilityLabel={seen ? "Seen" : "Sent"} name={seen ? "check-all" : "check"} size={16} color={seen ? "#7DF9C1" : "#E0F2FE"} /> : null}
                  </Row>
                </View>
              </Fragment>
            );
          })}
          {outgoing.map((m) => (
            <Fragment key={m.id}>
              <Pressable testID="chat-outgoing" disabled={!m.failed} onPress={() => again(m)} style={[bubble(true), m.failed ? { backgroundColor: "#BE123C" } : null]}>
                <T color="#fff" style={{ fontSize: 16, lineHeight: 22 }}>{m.text}</T>
                {m.failed ? null : <Feather name="clock" accessibilityLabel="Sending" size={13} color="#E0F2FE" style={{ alignSelf: "flex-end" }} />}
              </Pressable>
              {m.failed ? <T v="small" testID="chat-failed" color={C.roseText} style={{ alignSelf: "flex-end", maxWidth: "82%", textAlign: "right" }}>{m.failed}</T> : null}
            </Fragment>
          ))}
        </ScrollView>
        {offline ? <T v="small" testID="chat-offline" color={C.amberText} style={{ textAlign: "center", padding: 6 }}>No connection. Trying again…</T> : null}
        {closed ? <T testID="chat-closed" style={{ textAlign: "center", padding: 16, paddingBottom: 16 + insets.bottom }}>{closed}</T> : (
          <>
            <ScrollView horizontal testID="chat-quick" showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 6 }}>
              {quick.map((t) => <Pressable key={t} accessibilityRole="button" onPress={() => send(t)} style={{ minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16, justifyContent: "center" }}><T v="small" color={C.text}>{t}</T></Pressable>)}
            </ScrollView>
            <Row style={{ alignItems: "flex-end", padding: 12, paddingBottom: 12 + insets.bottom }}>
              <TextInput testID="chat-input" accessibilityLabel="Type a message" value={text} onChangeText={setText} maxLength={1000} multiline placeholder="Type a message" placeholderTextColor={C.muted} style={{ flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.input, color: C.text, fontFamily: F.body, fontSize: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} />
              <Pressable testID="chat-send-button" accessibilityRole="button" accessibilityLabel="Send message" disabled={!text.trim()} onPress={submit} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#0284C7", alignItems: "center", justifyContent: "center", opacity: text.trim() ? 1 : 0.4 }}><Feather name="send" size={20} color="#fff" /></Pressable>
            </Row>
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
