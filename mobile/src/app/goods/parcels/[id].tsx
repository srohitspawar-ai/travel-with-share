import { useState } from "react";
import { Image, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ask, openUrl, RateBox, Sheet, Tick } from "@/components/bits";
import Chat, { ChatCard } from "@/components/Chat";
import { ContactsForm, PriceBox } from "@/components/goods/Agree";
import { DocumentsCheck } from "@/components/goods/Checks";
import { useSendPlace } from "@/components/goods/TruckTracker";
import WhereIsParcel from "@/components/goods/WhereIsParcel";
import PhotoField from "@/components/PhotoField";
import { Btn, Card, Field, Loading, Notice, Row, Screen, T } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/api";
import { CARRIER_QUICK, SENDER_QUICK } from "@/lib/chatText";
import { errorMessage, formatDeparture, formatMoney, shortPlace } from "@/lib/format";
import { PARCEL_STATUS, type Parcel, type ParcelPhotos } from "@/lib/goods";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";

const NEEDS = { documents: "The sender checks your documents", contacts: "The sender adds the receiver's details", price: "Send your price, and the sender agrees" } as const;
const STEPS = ["requested", "accepted", "picked", "delivered"];

function CodeStep({ parcel, step, onDone }: { parcel: Parcel; step: "pickup" | "deliver"; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [photo, setPhoto] = useState("");
  const [checked, setChecked] = useState(false);
  const pickup = step === "pickup";
  const send = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${parcel.id}/${step}`, { code, photo, parcel_checked: checked }),
    onSuccess: () => { toast.success(pickup ? "Parcel picked up" : "Delivered"); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card testID={`step-${step}`}>
      <T v="h2">{pickup ? "Pick up the parcel" : "Deliver the parcel"}</T>
      <T v="small">{pickup ? "Open and check the parcel. Take a photo, then ask the sender for the pickup code. After this, the sender can see your live location until delivery." : `Hand it to ${parcel.receiver_name ?? "the receiver"}. Take a photo, then ask for the delivery code.`}</T>
      <PhotoField testID={`${step}-photo`} label={pickup ? "Photo at pickup" : "Photo at delivery"} value={photo} onChange={setPhoto} />
      {pickup ? <Tick testID="pickup-checked" checked={checked} onChange={setChecked}>I looked inside. It matches the photo and nothing is banned.</Tick> : null}
      <Field testID={`${step}-code`} label="4-digit code" mono value={code} keyboardType="number-pad" maxLength={4} onChangeText={(t) => setCode(t.replace(/\D/g, ""))} />
      <Btn testID={`${step}-submit`} big variant="success" label={pickup ? "I have the parcel" : "Complete delivery"} disabled={(pickup && !checked) || !photo || code.length !== 4} loading={send.isPending} onPress={() => send.mutate()} />
    </Card>
  );
}

/** Carrier's phone sends where it is while this is on. */
function ShareLocation({ id }: { id: string }) {
  const [on, setOn] = useState(false);
  const denied = useSendPlace(on, `/goods/parcels/${id}/location`);
  return <Card><Btn testID="parcel-share-location" variant={on ? "danger" : "primary"} label={on ? "Stop sharing location" : "Share my live location"} onPress={() => setOn(!on)} /><T v="tiny" color={denied && on ? C.roseText : undefined}>{denied && on ? "Location is blocked. Allow it in your phone settings." : "Before pickup, the sender can see it while this page is open."}</T></Card>;
}

const Code = ({ title, code, help }: { title: string; code: string; help: string }) => <Card tone={C.sky} style={{ alignItems: "center" }}><T v="h3">{title}</T><T v="mono" testID="code" style={{ fontSize: 38, lineHeight: 46, letterSpacing: 12 }}>{code}</T><T v="small" style={{ textAlign: "center" }}>{help}</T></Card>;

export default function GoodsParcel() {
  const { id = "", map, chat } = useLocalSearchParams<{ id: string; map?: string; chat?: string }>();
  const qc = useQueryClient();
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const q = useQuery({ queryKey: ["goods", "parcel", id], queryFn: () => apiGet<Parcel>(`/goods/parcels/${id}`), refetchInterval: 10_000 });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["goods"] });
  const act = useMutation({ mutationFn: (what: "accept" | "cancel") => apiPost(`/goods/parcels/${id}/${what}`), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const rate = useMutation({ mutationFn: (b: { stars: number; comment: string | null }) => apiPost(`/goods/parcels/${id}/rating`, b), onSuccess: () => { toast.success("Thanks for your rating"); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const report = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${id}/report`, { reason: reason.trim() }), onSuccess: () => { toast.success("Report sent"); setReporting(false); setReason(""); }, onError: (e) => toast.error(errorMessage(e, "Write a little more")) });
  const block = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${id}/block`), onSuccess: () => { toast.success("Blocked"); void qc.invalidateQueries(); router.replace("/goods?tab=mine" as Href); }, onError: (e) => toast.error(errorMessage(e)) });
  const p = q.data;
  // Photos are large and change only when the status does, so they are not part of the 10-second refresh.
  const pics = useQuery({ queryKey: ["parcel-photos", id, p?.status], queryFn: () => apiGet<ParcelPhotos>(`/goods/parcels/${id}/photos`), enabled: !!p, staleTime: Infinity, placeholderData: keepPreviousData }).data;
  if (!p) return <Screen testID="parcel-screen">{q.isError ? <Notice color={C.rose}>{errorMessage(q.error, "Parcel not found")}</Notice> : <Loading />}</Screen>;
  const at = STEPS.indexOf(p.status);
  const photos = ([["Parcel", pics?.photo], ["At pickup", pics?.pickup_photo], ["At delivery", pics?.delivery_photo]] as const).filter((x): x is readonly ["Parcel" | "At pickup" | "At delivery", string] => !!x[1]);
  const cancel = (title: string) => ask(title, "This cannot be undone.", "Yes", () => act.mutate("cancel"));
  const call = (who: string, phone: string) => <Btn icon="phone" variant="outline" label={`Call ${who}, ${phone}`} onPress={() => openUrl(`tel:${phone}`)} />;
  if (chat === "1" && p.chat_open)
    return <Chat path={`/goods/parcels/${p.id}`} name={p.other_name} about={`${p.what}, ${shortPlace(p.from_label)} → ${shortPlace(p.to_label)}`} otherId={p.other_id} quick={p.mine ? SENDER_QUICK : CARRIER_QUICK} empty="Agree the price and the pickup place here." warning={p.mine ? "Don't pay before pickup. Never share your codes in chat." : "Don't ask for money before pickup. Take the pickup code only when you have the parcel."} />;
  return (
    <Screen testID="parcel-screen" onRefresh={() => void q.refetch()}>
      <View style={{ gap: 6 }}>
        <T v="h1">{p.what}</T>
        <T v="small">{`${p.weight_kg} kg, ${shortPlace(p.from_label)} → ${shortPlace(p.to_label)}`}</T>
        <T v="h3" testID="parcel-status" color={C.emeraldText}>{PARCEL_STATUS[p.status]}</T>
        {at >= 0 ? <Row gap={4}>{STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= at ? C.emerald : C.card }} />)}</Row> : null}
      </View>
      {p.chat_open ? <ChatCard path={`/goods/parcels/${p.id}`} page={`/goods/parcels/${p.id}`} name={p.other_name} /> : null}
      {p.check_docs ? <DocumentsCheck parcelId={p.id} onChecked={refresh} onRefuse={() => cancel("Cancel this request?")} /> : null}
      {p.mine && !p.check_docs && p.needs.includes("contacts") ? <ContactsForm parcel={p} onDone={refresh} /> : null}
      {p.mine ? <WhereIsParcel parcel={p} startOpen={map === "1"} /> : null}
      {p.pickup_code ? <Code title="Pickup code" code={p.pickup_code} help="Tell the carrier when you hand over the parcel." /> : null}
      {p.status === "picked" && p.delivery_code ? <Code title="Delivery code" code={p.delivery_code} help={`Send this only to ${p.receiver_name ?? "the receiver"}. They tell it to the carrier on receiving the parcel.`} /> : null}
      {!p.mine && p.status === "accepted" && p.needs.length ? <Card tone={C.amber} testID="waiting-for"><T v="h3" color={C.amberText}>Before pickup:</T>{p.needs.map((n) => <T key={n} v="small" color={C.text}>{`•  ${NEEDS[n]}`}</T>)}</Card> : null}
      {!p.mine && p.status === "accepted" && !p.needs.length ? <CodeStep key="pickup" parcel={p} step="pickup" onDone={refresh} /> : null}
      {!p.mine && p.status === "picked" ? <CodeStep key="deliver" parcel={p} step="deliver" onDone={refresh} /> : null}
      {!p.mine && p.status === "requested" ? <Row><Btn testID="parcel-accept" big variant="success" label="Accept" loading={act.isPending} onPress={() => act.mutate("accept")} style={{ flex: 1 }} /><Btn testID="parcel-refuse" big variant="outline" label="Refuse" disabled={act.isPending} onPress={() => cancel("Refuse this parcel?")} style={{ flex: 1 }} /></Row> : null}
      {p.status === "delivered" && !p.rated ? <RateBox title={`Rate ${p.other_name}`} busy={rate.isPending} onSend={(stars, comment) => rate.mutate({ stars, comment })} /> : null}
      {p.price > 0 || p.status === "requested" || p.status === "accepted" ? <PriceBox parcel={p} onDone={refresh} /> : null}
      <Card>
        <T v="small">{`Leaves ${formatDeparture(p.departure_at)}${p.value > 0 ? `, value ${formatMoney(p.value)}` : ""}`}</T>
        <T v="h3">{`${p.mine ? "Carrier" : "Sender"}: ${p.other_name}${p.mine && p.vehicle_number ? `, ${p.vehicle_number}` : ""}`}</T>
        {p.other_phone ? call(p.other_name, p.other_phone) : null}
        {p.receiver_name ? <T v="h3">{`Receiver: ${p.receiver_name}`}</T> : null}
        {p.receiver_phone ? call(p.receiver_name ?? "receiver", p.receiver_phone) : null}
        <Row>{photos.map(([label, src]) => <View key={label} style={{ flex: 1, gap: 4 }}><Image source={{ uri: src }} accessibilityLabel={label} style={{ width: "100%", height: 100, borderRadius: 10, backgroundColor: C.input }} /><T v="tiny" style={{ textAlign: "center" }}>{label}</T></View>)}</Row>
        {pics && !photos.length ? <T v="small">Photos are removed 30 days after a parcel is finished.</T> : null}
      </Card>
      {!p.mine && p.status === "accepted" ? <ShareLocation id={p.id} /> : null}
      {(p.mine && (p.status === "requested" || p.status === "accepted")) || (!p.mine && p.status === "accepted") ? <Btn testID="parcel-cancel" variant="ghost" disabled={act.isPending} label={p.mine ? "Cancel request" : "Refuse this parcel"} onPress={() => cancel(p.mine ? "Cancel this request?" : "Refuse this parcel?")} /> : null}
      <Row style={{ justifyContent: "center" }}>
        <Btn testID="parcel-report" variant="ghost" label="Report a problem" onPress={() => setReporting(true)} />
        <Btn testID="parcel-block" variant="ghost" label="Block" disabled={block.isPending} onPress={() => ask(`Block ${p.other_name}?`, "You will not see or contact each other, and open requests are cancelled.", "Block", () => block.mutate())} />
      </Row>
      <Sheet open={reporting} onClose={() => setReporting(false)} title="Report a problem"><Field testID="report-reason" label="What happened?" value={reason} onChangeText={setReason} maxLength={500} multiline /><Btn testID="report-send" variant="danger" label="Send report" disabled={reason.trim().length < 3} loading={report.isPending} onPress={() => report.mutate()} /></Sheet>
    </Screen>
  );
}
