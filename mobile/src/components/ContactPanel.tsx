import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Btn, Card, Field, Loading, Row, T } from "@/components/ui";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { ContactShare, ContactState } from "@/lib/types";

/** Phone numbers are exchanged only after BOTH travellers agree (server-enforced). */
export default function ContactPanel({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const qc = useQueryClient();
  const key = ["contact", connectionId];
  const q = useQuery({ queryKey: key, queryFn: () => apiGet<ContactState>(`/connections/${connectionId}/contact`), refetchInterval: 10_000 });
  const [phone, setPhone] = useState("");
  const share = useMutation({
    mutationFn: (b: ContactShare) => apiPut<ContactState>(`/connections/${connectionId}/contact`, b),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success(s.contacts.length ? "Phone numbers exchanged" : `Saved — ${otherName} sees it once they agree too`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not share your number")),
  });
  const withdraw = useMutation({
    mutationFn: () => apiDelete<ContactState>(`/connections/${connectionId}/contact`),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success("Your number is hidden again");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const s = q.data;

  return (
    <Card testID="contact-panel">
      <Row>
        <Feather name="shield" size={16} color={C.emeraldText} />
        <T v="h3">Share phone numbers</T>
      </Row>
      <T v="tiny">Numbers are shown only when you and {otherName} both agree. You can withdraw any time.</T>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <T v="small" color={C.roseText}>Could not load contact sharing right now.</T> : null}
      {s && s.contacts.length > 0 ? (
        <View testID="contact-shared-list" style={{ gap: 8 }}>
          {s.contacts.map((c) => (
            <Row key={c.user_id} style={{ justifyContent: "space-between", backgroundColor: C.input, borderRadius: 12, padding: 10 }}>
              <T v="small" color={C.text}>{c.is_me ? "You" : c.name}</T>
              {c.is_me ? (
                <T v="mono" testID="contact-my-phone">{c.phone}</T>
              ) : (
                <Pressable testID="contact-other-phone" onPress={() => void Linking.openURL(`tel:${c.phone.replace(/[\s-]/g, "")}`)}>
                  <Row gap={4}>
                    <Feather name="phone" size={14} color={C.emeraldText} />
                    <T v="mono" color={C.emeraldText}>{c.phone}</T>
                  </Row>
                </Pressable>
              )}
            </Row>
          ))}
        </View>
      ) : null}
      {s && !s.contacts.length ? (
        <T v="small" color={C.text} testID="contact-status">
          {s.my_consent && !s.other_consented ? `You agreed. Waiting for ${otherName} to agree.` : !s.my_consent && s.other_consented ? `${otherName} agreed to share. Share yours to see each other's number.` : "Nobody has shared a number yet."}
        </T>
      ) : null}
      {s && !s.my_consent ? (
        <View style={{ gap: 8 }}>
          <Field testID="contact-phone-input" keyboardType="phone-pad" placeholder="+91 98765 43210" value={phone} onChangeText={setPhone} maxLength={20} />
          <Btn testID="contact-share-button" label="I agree, share my number" icon="phone" variant="success" loading={share.isPending} disabled={phone.trim().length < 7} onPress={() => share.mutate({ phone })} />
        </View>
      ) : null}
      {s?.my_consent ? <Btn testID="contact-withdraw-button" label="Stop sharing my number" variant="outline" loading={withdraw.isPending} onPress={() => withdraw.mutate()} /> : null}
    </Card>
  );
}
