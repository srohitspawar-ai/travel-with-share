import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture, isMobile, shortPlace } from "@/lib/format";
import { activeParcel, PARCEL_STATUS, VEHICLE_KINDS, type Carrier, type CarrierDocs, type ParcelSummary, type Trip, type VehicleKind } from "@/lib/goods";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Place } from "@/lib/types";
import { ask, PhoneField, Tick } from "../bits";
import DateTimeField from "../DateTimeField";
import PhotoField from "../PhotoField";
import PlacePicker from "../PlacePicker";
import { Btn, Card, Chips, Field, Loading, Notice, Row, T } from "../ui";
import { Photo, VerifiedBadge } from "./Checks";

function ApplyForm({ carrier, docs, onSaved }: { carrier: Carrier | null; docs?: CarrierDocs; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(carrier?.name ?? "");
  const [phone, setPhone] = useState(carrier?.phone ?? "");
  const [number, setNumber] = useState(carrier?.vehicle_number ?? "");
  const [kind, setKind] = useState<VehicleKind>(carrier?.vehicle_kind ?? "tempo");
  const [vehicle, setVehicle] = useState(docs?.vehicle_photo ?? "");
  const [licence, setLicence] = useState(docs?.licence_photo ?? "");
  const [rc, setRc] = useState(docs?.rc_photo ?? "");
  const [ok, setOk] = useState(false);
  const [share, setShare] = useState(false);
  const again = carrier?.status === "rejected";
  const apply = useMutation({
    mutationFn: () => apiPost<Carrier>("/goods/carrier", { name: name.trim(), phone: phone.trim(), vehicle_kind: kind, vehicle_number: number.trim(), vehicle_photo: vehicle, licence_photo: licence, rc_photo: rc, declared: ok, share_docs: share }),
    onSuccess: () => {
      toast.success(again ? "Sent for approval" : "Saved. You can publish now");
      void qc.invalidateQueries({ queryKey: ["goods", "me"] });
      qc.removeQueries({ queryKey: ["goods-my-documents"] });
      onSaved?.();
    },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  const ready = name.trim().length >= 2 && isMobile(phone) && number.trim().length >= 6 && vehicle && licence && rc && ok && share;
  return (
    <Card testID="carrier-form">
      <T v="h2">{docs ? "Change vehicle or documents" : "Register your goods vehicle"}</T>
      <T v="small">Then you can publish right away. Do not upload Aadhaar. You can cover your address and date of birth.</T>
      <Field testID="carrier-name" label="Your name" value={name} onChangeText={setName} maxLength={60} />
      <PhoneField testID="carrier-phone" label="Mobile number" value={phone} onChange={setPhone} />
      <Chips id="carrier-kind" options={Object.keys(VEHICLE_KINDS) as VehicleKind[]} value={kind} onChange={setKind} label={(k) => VEHICLE_KINDS[k]} />
      <Field testID="carrier-number" label="Truck number, e.g. MH 12 AB 1234" value={number} autoCapitalize="characters" onChangeText={(t) => setNumber(t.toUpperCase())} maxLength={15} />
      <PhotoField testID="carrier-vehicle-photo" label="Photo of the vehicle with number plate" value={vehicle} onChange={setVehicle} />
      <PhotoField testID="carrier-licence-photo" label="Photo of driving licence" value={licence} onChange={setLicence} />
      <PhotoField testID="carrier-rc-photo" label="Photo of vehicle RC" value={rc} onChange={setRc} />
      <Tick testID="carrier-declare" checked={ok} onChange={setOk}>This is a goods vehicle, and its registration, insurance, permit (if needed) and my licence are valid.</Tick>
      <Tick testID="carrier-share" checked={share} onChange={setShare}>Everyone can see my truck photo and number. Senders whose parcel I accept can see my licence and RC to check me.</Tick>
      <Btn testID="carrier-submit" big label={again ? "Send for approval" : "Save and continue"} disabled={!ready} loading={apply.isPending} onPress={() => apply.mutate()} />
    </Card>
  );
}

/** Required before every publish: the saved truck number and documents, opened with a tap. */
function DocumentsStep({ carrier, confirmed, onConfirm, onChange }: { carrier: Carrier; confirmed: boolean; onConfirm: () => void; onChange: (docs: CarrierDocs) => void }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["goods-my-documents"], queryFn: () => apiGet<CarrierDocs>("/goods/carrier/documents"), enabled: open, staleTime: 300_000 });
  const color = confirmed ? C.emerald : C.rose;
  return (
    <View style={{ gap: 12, borderRadius: 14, borderWidth: 2, borderColor: color, backgroundColor: tint(color, 0.1), padding: 12 }}>
      <Pressable testID="docs-step" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
        <Row style={{ gap: 12 }}><Feather name={confirmed ? "check-circle" : "file-text"} size={24} color={confirmed ? C.emerald : C.roseText} /><View style={{ flex: 1 }}><T v="h3">{`Vehicle and documents${confirmed ? "" : " (required)"}`}</T><T v="small">{`${carrier.vehicle_number}, ${confirmed ? "checked" : "tap to open and check"}`}</T></View><Feather name={open ? "chevron-down" : "chevron-right"} size={22} color={C.muted} /></Row>
      </Pressable>
      {open && q.isError ? <T v="small" color={C.roseText}>{errorMessage(q.error, "Could not load your documents")}</T> : null}
      {open && q.isPending ? <Loading /> : null}
      {open && q.data ? (
        <>
          <Row style={{ flexWrap: "wrap" }}><T v="small" color={C.text}>{`${q.data.name}, ${VEHICLE_KINDS[q.data.vehicle_kind]}`}</T><VerifiedBadge verified={q.data.status === "approved"} /></Row>
          <Photo src={q.data.vehicle_photo} label="Vehicle" /><Photo src={q.data.licence_photo} label="Driving licence" /><Photo src={q.data.rc_photo} label="Vehicle RC" />
          <T v="tiny">The sender checks these before giving you a parcel.</T>
          <Btn testID="docs-step-ok" label="These are correct" variant="success" onPress={() => { onConfirm(); setOpen(false); }} />
          <Btn testID="docs-step-change" label="Change vehicle or documents" variant="outline" onPress={() => onChange(q.data)} />
        </>
      ) : null}
    </View>
  );
}

function PublishForm({ carrier, onChange }: { carrier: Carrier; onChange: (docs: CarrierDocs) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [docsOk, setDocsOk] = useState(false);
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [when, setWhen] = useState(() => new Date(Date.now() + 3_600_000));
  const [kg, setKg] = useState("");
  const [note, setNote] = useState("");
  const publish = useMutation({
    mutationFn: () => apiPost<Trip>("/goods/trips", { pickup: from, destination: to, departure_at: when.toISOString(), space_kg: Number(kg), note: note.trim() }),
    onSuccess: () => { toast.success("Your free space is published"); void qc.invalidateQueries({ queryKey: ["goods"] }); router.push("/my-rides?type=goods" as Href); },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  return (
    <Card testID="publish-space">
      <T v="h2">I have space</T>
      <DocumentsStep carrier={carrier} confirmed={docsOk} onConfirm={() => setDocsOk(true)} onChange={onChange} />
      <PlacePicker id="pickup" title="From" accent={C.sky} value={from} onChange={setFrom} near={to?.point} showNearby={false} />
      <PlacePicker id="destination" title="To" accent={C.emerald} value={to} onChange={setTo} near={from?.point} showNearby={false} />
      <DateTimeField testID="trip-when" label="When do you leave?" value={when} onChange={setWhen} />
      <Field testID="trip-kg" label="Free space (kg)" value={kg} keyboardType="number-pad" onChangeText={(t) => setKg(t.replace(/\D/g, ""))} maxLength={5} />
      <Field testID="trip-note" label="Note (optional)" value={note} onChangeText={setNote} maxLength={200} />
      {!docsOk ? <T v="tiny" color={C.roseText} style={{ textAlign: "center" }}>Open and check your documents first.</T> : null}
      <Btn testID="trip-publish" big variant="success" label="Publish" disabled={!docsOk || !from || !to || !(Number(kg) >= 1)} loading={publish.isPending} onPress={() => publish.mutate()} />
    </Card>
  );
}

export default function CarrierTab({ carrier }: { carrier: Carrier | null }) {
  const qc = useQueryClient();
  const router = useRouter();
  const trips = useQuery({ queryKey: ["goods", "trips", "mine"], queryFn: () => apiGet<Trip[]>("/goods/trips/mine") });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 15_000 });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["goods"] });
  const failed = (e: unknown) => toast.error(errorMessage(e));
  const cancel = useMutation({ mutationFn: (id: string) => apiDelete(`/goods/trips/${id}`), onSuccess: refresh, onError: failed });
  const finish = useMutation({ mutationFn: (id: string) => apiPost(`/goods/trips/${id}/finish`), onSuccess: () => { toast.success("Trip finished. You can publish the next one"); refresh(); }, onError: failed });
  const agree = useMutation({ mutationFn: () => apiPost("/goods/carrier/share"), onSuccess: refresh, onError: failed });
  const [editing, setEditing] = useState<CarrierDocs | null>(null);
  if (!carrier || carrier.status === "rejected") return <>{carrier ? <Notice color={C.rose} testID="carrier-rejected">{`Not approved. ${carrier.note ?? ""} You can send them again.`}</Notice> : null}<ApplyForm carrier={carrier} /></>;
  if (carrier.status === "pending" && carrier.needs_approval) return <Notice color={C.amber} testID="carrier-pending">Your documents are waiting for approval. You will get an alert.</Notice>;
  if (!carrier.share_docs)
    return (
      <Card testID="carrier-agree"><T v="h2">One more step</T><T v="small">You no longer need to wait for approval. Everyone will see your truck photo and number. Senders whose parcel you accept will see your licence and RC to check you.</T><Btn testID="carrier-agree-button" big label="I agree, continue" loading={agree.isPending} onPress={() => agree.mutate()} /></Card>
    );
  const active = trips.data?.filter((t) => !t.over) ?? [];
  return (
    <>
      {trips.isError ? <T v="small" color={C.roseText}>Could not load your trips.</T> : trips.isPending ? <Loading /> : active.length ? (
        <Notice color={C.amber} testID="one-trip-note">You have an active goods trip. Finish or cancel it to publish another.</Notice>
      ) : editing ? <><ApplyForm carrier={carrier} docs={editing} onSaved={() => setEditing(null)} /><Btn label="Back" variant="outline" onPress={() => setEditing(null)} /></> : <PublishForm carrier={carrier} onChange={setEditing} />}
      {active.map((t) => {
        const here = parcels.data?.filter((p) => !p.mine && p.trip_id === t.id) ?? [];
        return (
          <Card key={t.id} testID={`my-trip-${t.id}`}>
            <T v="h3">{`${shortPlace(t.pickup.label)} → ${shortPlace(t.destination.label)}`}</T>
            <T v="small">{`${formatDeparture(t.departure_at)}, ${t.free_kg} of ${t.space_kg} kg free`}</T>
            {here.filter(activeParcel).map((p) => (
              <Pressable key={p.id} testID={`trip-parcel-${p.id}`} accessibilityRole="button" onPress={() => router.push(`/goods/parcels/${p.id}` as Href)} style={{ borderRadius: 14, borderWidth: 1, borderColor: tint(C.amber, 0.5), backgroundColor: tint(C.amber, 0.1), padding: 12, gap: 2 }}>
                <T v="h3">{`${p.other_name}: ${p.what}`}</T><T v="small" color={C.amberText}>{p.status === "requested" ? "Chat or accept" : PARCEL_STATUS[p.status]}</T><T v="tiny">{`${shortPlace(p.from_label)} → ${shortPlace(p.to_label)}, ${p.weight_kg} kg`}</T>
              </Pressable>
            ))}
            {new Date(t.departure_at) <= new Date() || here.some((p) => p.status === "delivered") ? <Btn testID={`trip-finish-${t.id}`} label="Finish trip" variant="success" loading={finish.isPending} onPress={() => ask("Finish this trip?", "Have you reached and finished this trip?", "Finish trip", () => finish.mutate(t.id))} /> : null}
            <Btn testID={`trip-cancel-${t.id}`} label="Cancel trip" variant="outline" disabled={cancel.isPending} onPress={() => ask("Cancel this trip?", "Open parcel requests are cancelled too.", "Cancel trip", () => cancel.mutate(t.id))} />
          </Card>
        );
      })}
    </>
  );
}
