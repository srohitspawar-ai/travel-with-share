import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { openUrl } from "@/components/bits";
import { Btn, Card, Field, Notice, Screen, T } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";

interface MyHelp { id: string; text: string; created_at: string; reply: string | null }

export default function ContactSupport() {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["my-help"], queryFn: () => apiGet<MyHelp[]>("/support/messages"), refetchInterval: 30_000 });
  const send = useMutation({ mutationFn: () => apiPost("/support/messages", { text: text.trim() }), onSuccess: () => { setText(""); toast.success("Sent. We will answer here."); void qc.invalidateQueries({ queryKey: ["my-help"] }); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Screen testID="contact-screen" onRefresh={() => void q.refetch()}>
      <Card>
        <Field testID="contact-text" label="What is the problem?" multiline value={text} onChangeText={setText} maxLength={1000} />
        <Btn testID="contact-send" big label="Send" disabled={text.trim().length < 5} loading={send.isPending} onPress={() => send.mutate()} />
        <T v="small" color={C.amberText}>In danger or hurt? Do not wait here.</T>
        <Btn label="Call 112" icon="phone" variant="outline" onPress={() => openUrl("tel:112")} />
      </Card>
      {q.isError ? <T v="small" color={C.roseText}>Could not load your messages.</T> : null}
      {q.data?.map((m) => <Card key={m.id} testID="contact-message"><T>{m.text}</T><T v="tiny">{formatDeparture(m.created_at)}</T>{m.reply ? <Notice color={C.sky}>{`Support: ${m.reply}`}</Notice> : <T v="small" color={C.amberText}>Waiting for our answer</T>}</Card>)}
    </Screen>
  );
}
