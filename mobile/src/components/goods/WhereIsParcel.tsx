import { useMemo, useState } from "react";
import { View } from "react-native";
import { km } from "@/lib/distance";
import { isRough, roughCircle, roughText } from "@/lib/fix";
import type { Parcel } from "@/lib/goods";
import { C } from "@/lib/theme";
import { useTick } from "@/lib/useNow";
import MapView from "../MapView";
import { Btn, Card, Row, T } from "../ui";

const LIVE_MS = 60_000;
function ago(ms: number) {
  const min = Math.floor(ms / 60_000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ${min % 60} min ago`;
}

/** Sender's view: one button, then a map that keeps updating (the parcel reloads every 10 seconds). */
export default function WhereIsParcel({ parcel: p, startOpen }: { parcel: Parcel; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const now = useTick(10_000);
  const at = p.position, key = at ? `${at.lat},${at.lng},${at.accuracy}` : "";
  // Same position, same map: it is drawn again only when the truck moved.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const points = useMemo(() => [{ point: p.pickup_point, color: C.sky, label: "Pickup" }, { point: p.drop_point, color: C.emerald, label: "Drop" }, ...(at ? [{ point: { lat: at.lat, lng: at.lng }, color: C.amber, label: "Your parcel" }] : [])], [p.id, key]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const circles = useMemo(() => roughCircle(at, C.amber), [key]);
  if (p.status !== "picked" && !at) return null;
  if (!open) return <Btn testID="where-is-parcel" big variant="success" icon="map-pin" label="Where is my parcel?" onPress={() => setOpen(true)} />;
  const age = p.position_at ? Math.max(0, now - new Date(p.position_at).getTime()) : null;
  const live = age !== null && age < LIVE_MS;
  return (
    <Card testID="parcel-tracking">
      <Row style={{ justifyContent: "space-between" }}>
        <Row>{at ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: live ? C.emerald : C.amber }} /> : null}<T v="h3" testID="tracking-state" color={live ? C.emeraldText : C.amberText}>{!at ? "Waiting for the carrier's location…" : live ? "Live now" : `Last seen ${ago(age ?? 0)}`}</T></Row>
        <Btn label="Hide" variant="outline" onPress={() => setOpen(false)} />
      </Row>
      <MapView testID="parcel-map" height={320} points={points} circles={circles} />
      {at && isRough(at.accuracy) ? <T v="tiny" color={C.amberText}>{`Place is ${roughText(at.accuracy)}`}</T> : null}
      <T v="small">{at ? `About ${Math.round(km(at.lat, at.lng, p.drop_point.lat, p.drop_point.lng))} km in a straight line to the drop` : "The orange dot is your parcel."}</T>
      {at && !live ? <T v="tiny">The carrier's phone may be locked, offline or on a call. You can call them below.</T> : null}
    </Card>
  );
}
