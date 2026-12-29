import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiDelete } from "@/lib/api";
import { errorMessage, formatDeparture, formatMoney, shortPlace } from "@/lib/format";
import { PARCEL_STATUS, type ParcelSummary, type Trip } from "@/lib/goods";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { splitGoods, useMyGoods } from "@/lib/useNow";
import { ask, Sheet } from "../bits";
import { Btn, Card, Row, T } from "../ui";

export function ParcelRow({ p }: { p: ParcelSummary }) {
  const router = useRouter();
  const map = p.mine && p.status === "picked";
  return (
    <Pressable testID={`parcel-row-${p.id}`} accessibilityRole="button" onPress={() => router.push(`/goods/parcels/${p.id}${map ? "?map=1" : ""}` as Href)}>
      <Card style={{ gap: 4 }}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}><T v="h3" style={{ flex: 1 }}>{p.what}</T><T v="small" color={p.status === "declined" || p.status === "cancelled" ? C.roseText : C.emeraldText}>{PARCEL_STATUS[p.status]}</T></Row>
        <T v="small">{`${shortPlace(p.from_label)} → ${shortPlace(p.to_label)}, ${formatDeparture(p.departure_at)}`}</T>
        <T v="small">{`${p.mine ? "Carried by" : "Sent by"} ${p.other_name}${p.price > 0 ? `, ${formatMoney(p.price)}` : ""}`}</T>
        {map ? <T v="small" color={C.emeraldText}>See where it is on the map</T> : null}
      </Card>
    </Pressable>
  );
}

/** ⋮ on my own goods trips. The API checks ownership again. */
function TripMenu({ trip }: { trip: Trip }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const run = useMutation({
    mutationFn: (remove: boolean) => apiDelete(`/goods/trips/${trip.id}${remove ? "?remove=true" : ""}`),
    onSuccess: (_r, remove) => { toast.success(remove ? "Trip deleted" : "Trip cancelled"); void qc.invalidateQueries({ queryKey: ["goods"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const choose = (remove: boolean) => { setOpen(false); ask(remove ? "Delete this trip?" : "Cancel this trip?", remove ? "It is removed from your list too. Open parcel requests are cancelled." : "Others will no longer see it, and open parcel requests are cancelled.", remove ? "Delete trip" : "Cancel trip", () => run.mutate(remove)); };
  return (
    <>
      <Pressable testID={`trip-menu-${trip.id}`} accessibilityLabel="Trip options" hitSlop={12} onPress={() => setOpen(true)}><Feather name="more-vertical" size={20} color={C.muted} /></Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title="Trip options">
        {trip.status === "open" && !trip.over ? <Btn label="Cancel trip" icon="slash" variant="outline" big onPress={() => choose(false)} /> : null}
        <Btn label="Delete trip" icon="trash-2" variant="outline" big onPress={() => choose(true)} />
      </Sheet>
    </>
  );
}

/** Everything I did in Goods: trips I published, parcels I sent and parcels I carry. */
export default function MyGoods({ past }: { past: boolean }) {
  const router = useRouter();
  const { trips, parcels } = useMyGoods();
  const shown = splitGoods(trips.data ?? [], parcels.data ?? [], past);
  const group = (title: string, list: ParcelSummary[]) => (list.length ? <View style={{ gap: 10 }}><T v="h2">{title}</T>{list.map((p) => <ParcelRow key={p.id} p={p} />)}</View> : null);
  return (
    <>
      {trips.isError || parcels.isError ? <T v="small" color={C.roseText}>Could not load your goods.</T> : null}
      {shown.trips.length ? (
        <View style={{ gap: 10 }} testID="goods-published">
          <T v="h2">Goods trips I published</T>
          {shown.trips.map((t) => (
            <Card key={t.id} style={{ gap: 4 }}>
              <Row style={{ alignItems: "flex-start" }}><T v="h3" style={{ flex: 1 }}>{`${shortPlace(t.pickup.label)} → ${shortPlace(t.destination.label)}`}</T><T v="small" color={t.status === "cancelled" ? C.roseText : C.emeraldText}>{t.status === "cancelled" ? "Cancelled" : t.status === "completed" || t.over ? "Finished" : new Date(t.departure_at) < new Date() ? "On the way" : "Open"}</T><TripMenu trip={t} /></Row>
              <T v="small">{`${formatDeparture(t.departure_at)}, ${t.free_kg} of ${t.space_kg} kg free`}</T>
              {!past ? <Btn label="See who wants to send" variant="outline" onPress={() => router.push("/goods?tab=carry" as Href)} style={{ marginTop: 6 }} /> : null}
            </Card>
          ))}
        </View>
      ) : null}
      {group("Parcels I carry", shown.parcels.filter((p) => !p.mine))}
      {group("Parcels I sent", shown.parcels.filter((p) => p.mine))}
    </>
  );
}
