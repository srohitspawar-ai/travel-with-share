import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiPost } from "@/lib/api";
import { errorMessage, formatMoney, isMobile } from "@/lib/format";
import type { Parcel } from "@/lib/goods";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { PhoneField } from "../bits";
import { Btn, Card, Field, T } from "../ui";

/** The truck owner sends the price settled in chat; it counts once the sender taps Agree. */
export function PriceBox({ parcel: p, onDone }: { parcel: Parcel; onDone: () => void }) {
  const [price, setPrice] = useState("");
  const [change, setChange] = useState(false);
  const failed = (e: unknown) => { toast.error(errorMessage(e)); onDone(); };
  const send = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${p.id}/price`, { price: Number(price) }), onSuccess: () => { toast.success("Price sent to the sender"); setChange(false); onDone(); }, onError: failed });
  const agree = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${p.id}/price/agree`, { price: p.offer }), onSuccess: () => { toast.success("Price agreed"); onDone(); }, onError: failed });
  const line = (text: string, n: number) => <><T v="small">{text}</T><T v="h1" color={C.emeraldText}>{formatMoney(n)}</T></>;
  if (p.price > 0) return <Card testID="price-agreed" style={{ gap: 4 }}>{line(p.mine ? "You pay" : "You get", p.price)}<T v="tiny">{p.mine ? "Pay the truck owner directly by cash or UPI, not before pickup." : "The sender pays you directly by cash or UPI."}</T></Card>;
  if (p.mine)
    return (
      <Card testID="price-box">
        {p.offer ? <>{line("The truck owner asks", p.offer)}<Btn testID="price-agree" variant="success" big label={`Agree to ${formatMoney(p.offer)}`} loading={agree.isPending} onPress={() => agree.mutate()} /><T v="tiny">Not right? Tell them in the chat.</T></> : <T v="small">Price: ask in the chat. The truck owner then sends it here for you to agree.</T>}
      </Card>
    );
  if (p.offer && !change) return <Card testID="price-box">{line("You asked", p.offer)}<T v="tiny">Waiting for the sender to agree</T><Btn testID="price-change" variant="outline" label="Change" onPress={() => setChange(true)} /></Card>;
  const n = Number(price);
  return <Card testID="price-box"><Field testID="price-input" label="Your price for this parcel (₹)" keyboardType="number-pad" value={price} maxLength={6} onChangeText={(t) => setPrice(t.replace(/\D/g, ""))} /><Btn testID="price-send" label="Send price" disabled={!(n >= 1 && n <= 100000)} loading={send.isPending} onPress={() => send.mutate()} /></Card>;
}

/** After the truck owner accepts: who to call at pickup and who receives the parcel. */
export function ContactsForm({ parcel: p, onDone }: { parcel: Parcel; onDone: () => void }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState(p.receiver_name ?? "");
  const [receiver, setReceiver] = useState(p.receiver_phone ?? "");
  const [tried, setTried] = useState(false);
  const noName = name.trim().length < 2;
  const save = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${p.id}/contacts`, { sender_phone: phone.trim(), receiver_name: name.trim(), receiver_phone: receiver.trim() }), onSuccess: () => { toast.success("Saved"); onDone(); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card tone={C.sky} testID="contacts-form">
      <T v="h2">Who will receive the parcel?</T>
      <T v="small">Fill in all 3 boxes to get your pickup code.</T>
      <PhoneField testID="contact-phone" label="Your mobile number" value={phone} onChange={setPhone} showMissing={tried} />
      <Field testID="contact-receiver" label="Receiver's name" value={name} onChangeText={setName} maxLength={60} />
      {tried && noName ? <T v="tiny" color={C.roseText}>Enter the receiver's name</T> : null}
      <PhoneField testID="contact-receiver-phone" label="Receiver's mobile number" value={receiver} onChange={setReceiver} showMissing={tried} />
      <Btn testID="contacts-save" big variant="success" label="Save" loading={save.isPending} onPress={() => { setTried(true); if (isMobile(phone) && !noName && isMobile(receiver)) save.mutate(); }} />
      <T v="tiny">The truck owner sees your number now, and the receiver's only after pickup.</T>
    </Card>
  );
}
