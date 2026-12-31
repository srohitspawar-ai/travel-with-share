import { useState } from "react";
import { Image, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { DocumentCheck, VehicleCheck as Vehicle } from "@/lib/goods";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { Tick } from "../bits";
import { Btn, Card, Loading, Row, T } from "../ui";

export function VerifiedBadge({ verified }: { verified: boolean }) {
  const color = verified ? C.emeraldText : C.roseText;
  return <View style={{ flexDirection: "row", gap: 5, alignItems: "center", alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: tint(verified ? C.emerald : C.rose, 0.18) }}><Feather name={verified ? "shield" : "alert-triangle"} size={13} color={color} /><T v="tiny" color={color}>{verified ? "Verified" : "Not verified yet"}</T></View>;
}

export const Photo = ({ src, label, checking }: { src: string; label: string; checking?: boolean }) => (
  <View style={{ gap: 4 }}>
    <T v="tiny" color={C.soft}>{label}</T>
    <Image source={{ uri: src }} accessibilityLabel={label} resizeMode="contain" style={{ width: "100%", height: 220, borderRadius: 10, backgroundColor: C.input }} />
    {checking ? <T v="tiny" color="#fff" style={{ textAlign: "center", backgroundColor: "#000", paddingVertical: 4 }}>ONLY FOR CHECKING · Travel With Share</T> : null}
  </View>
);

/** Before asking to send: look at the truck and its number. */
export function VehicleCheck({ tripId, onChecked }: { tripId: string; onChecked: () => void }) {
  const [ok, setOk] = useState(false);
  const q = useQuery({ queryKey: ["goods-vehicle", tripId], queryFn: () => apiGet<Vehicle>(`/goods/trips/${tripId}/vehicle`), staleTime: 60_000 });
  if (q.isError) return <T v="small" color={C.roseText}>{errorMessage(q.error, "Could not load the vehicle")}</T>;
  if (!q.data) return <Loading />;
  return (
    <Card tone={C.rose} testID="vehicle-check">
      <T v="h2" color={C.roseSoft}>Check this vehicle first</T>
      <Photo src={q.data.vehicle_photo} label="Vehicle" />
      <Row style={{ flexWrap: "wrap" }}><T v="mono" style={{ fontSize: 18 }}>{q.data.vehicle_number}</T><VerifiedBadge verified={q.data.verified} /></Row>
      {!q.data.verified ? <T v="tiny" color={C.roseSoft}>We have not checked this carrier. Look carefully, and do not pay before pickup.</T> : null}
      <Tick checked={ok} onChange={setOk} testID="vehicle-check-tick">The number in the photo matches the number shown here.</Tick>
      <Btn testID="vehicle-check-next" label="Continue" disabled={!ok} onPress={onChecked} />
    </Card>
  );
}

/** After the carrier accepts: look at licence and RC, then the sender adds contact details. */
export function DocumentsCheck({ parcelId, onChecked, onRefuse }: { parcelId: string; onChecked: () => void; onRefuse: () => void }) {
  const [ok, setOk] = useState(false);
  const q = useQuery({ queryKey: ["goods-documents", parcelId], queryFn: () => apiGet<DocumentCheck>(`/goods/parcels/${parcelId}/documents`), gcTime: 0 });
  const done = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${parcelId}/checked`), onSuccess: onChecked, onError: (e) => toast.error(errorMessage(e)) });
  if (q.isError) return <T v="small" color={C.roseText}>{errorMessage(q.error, "Could not load the documents")}</T>;
  if (!q.data) return <Loading />;
  const d = q.data;
  return (
    <Card tone={C.rose} testID="documents-check">
      <T v="h2" color={C.roseSoft}>Check documents before you give the parcel</T>
      <Row style={{ flexWrap: "wrap" }}><T v="h3">{d.carrier_name}</T><T v="mono">{d.vehicle_number}</T><VerifiedBadge verified={d.verified} /></Row>
      <Photo checking src={d.vehicle_photo} label="Vehicle" /><Photo checking src={d.licence_photo} label="Driving licence" /><Photo checking src={d.rc_photo} label="Vehicle RC" />
      {[`Name on the licence is ${d.carrier_name}`, "Truck number is the same in the photo and the RC", "Licence and RC are not expired"].map((t) => <T key={t} v="small" color={C.roseSoft}>{`•  ${t}`}</T>)}
      <Tick checked={ok} onChange={setOk} testID="documents-check-tick">I checked these documents and they look right.</Tick>
      <Btn testID="documents-check-ok" label="Documents are fine" variant="success" big disabled={!ok} loading={done.isPending} onPress={() => done.mutate()} />
      <Btn testID="documents-check-refuse" label="Something is wrong: cancel" variant="outline" onPress={onRefuse} />
    </Card>
  );
}
