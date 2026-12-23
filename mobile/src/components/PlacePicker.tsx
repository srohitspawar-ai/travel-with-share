import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import * as Location from "expo-location";
import { Feather } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { errorMessage, PLACE_TYPE_LABELS } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { GeoPoint, Place, PlaceResult, PlaceType } from "@/lib/types";
import { Btn, Chip, Field, Row, styles, T } from "./ui";
import { NEARBY, samePoint, useNearby } from "./useNearby";

const TYPES = Object.keys(PLACE_TYPE_LABELS) as PlaceType[];

export function reversePlace(p: GeoPoint) {
  return apiGet<PlaceResult>(`/geo/reverse?lat=${p.lat}&lng=${p.lng}`);
}

export function resultToPlace(r: PlaceResult): Place {
  return { label: r.name && !r.label.startsWith(r.name) ? `${r.name}, ${r.label}` : r.label, place_type: r.place_type, point: { lat: r.lat, lng: r.lng } };
}

export default function PlacePicker({ id, title, accent, value, onChange, pickingOnMap, onPickOnMap, near }: { id: string; title: string; accent: string; value: Place | null; onChange: (p: Place | null) => void; pickingOnMap?: boolean; onPickOnMap?: () => void; near?: GeoPoint | null }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const search = useMutation({
    mutationFn: (query: string) => apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(query)}${near ? `&lat=${near.lat}&lng=${near.lng}` : ""}`),
    onError: (e) => toast.error(errorMessage(e, "Place search failed")),
  });
  const locate = useMutation({
    mutationFn: async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") throw new Error("denied");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return reversePlace({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    },
    onSuccess: (r) => onChange(resultToPlace(r)),
    onError: () => toast.error("Could not read your location — allow location access or search instead"),
  });
  const nearby = useNearby(value, onChange);
  const run = () => {
    if (q.trim().length >= 2) search.mutate(q.trim());
  };

  return (
    <View style={{ gap: 8 }} testID={`place-picker-${id}`}>
      <Row>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent }} />
        <T v="h3">{title}</T>
      </Row>
      {value ? (
        <View style={[styles.option, { borderColor: C.line, backgroundColor: C.input, gap: 10 }]}>
          <Row style={{ alignItems: "flex-start" }}>
            <Feather name="map-pin" size={16} color={accent} style={{ marginTop: 2 }} />
            <T testID={`${id}-selected-label`} style={{ flex: 1 }}>{value.label}</T>
            <Pressable testID={`${id}-clear-button`} accessibilityLabel="Change place" onPress={() => { nearby.reset(); onChange(null); }} hitSlop={10}>
              <Feather name="x" size={18} color={C.muted} />
            </Pressable>
          </Row>
          <View style={styles.wrapRow}>
            {TYPES.map((t) => (
              <Chip key={t} testID={`${id}-type-${t}`} label={PLACE_TYPE_LABELS[t]} active={value.place_type === t} onPress={() => nearby.pickType(t)} />
            ))}
          </View>
          {nearby.loading ? <T v="tiny">Searching nearby…</T> : null}
          {nearby.message ? <T v="tiny" testID={`${id}-nearby-message`} color={C.amber}>{nearby.message}</T> : null}
          {nearby.list ? (
            <View testID={`${id}-nearby-select`} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, overflow: "hidden" }}>
              <Pressable testID={`${id}-nearby-toggle`} accessibilityLabel={`Choose from nearby ${NEARBY[nearby.list.type].plural}`} onPress={() => setOpen(!open)} style={{ padding: 12, flexDirection: "row", gap: 8, alignItems: "center" }}>
                <T style={{ flex: 1 }}>{`${nearby.list.items.length} nearby ${NEARBY[nearby.list.type].plural}`}</T>
                <Feather name={open ? "chevron-up" : "chevron-down"} size={18} color={C.muted} />
              </Pressable>
              {open ? (
                <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
                  {nearby.list.items.map((p, i) => (
                    <Pressable key={`${p.lat},${p.lng}`} testID={`${id}-nearby-option-${i}`} onPress={() => { nearby.choose(i); setOpen(false); }} style={{ padding: 12, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: samePoint(p, value) ? tint(C.sky, 0.15) : C.input }}>
                      <T v="small">{`${p.name} · ${p.distance_km} km`}</T>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <>
          <Row>
            <Field testID={`${id}-search-input`} value={q} onChangeText={setQ} onSubmitEditing={run} returnKeyType="search" placeholder="Airport, station, bus stop, office, address…" style={{ flex: 1 }} />
            <Btn testID={`${id}-search-button`} label="" icon="search" onPress={run} loading={search.isPending} style={{ width: 48 }} />
          </Row>
          <Row>
            {onPickOnMap ? (
              <Chip testID={`${id}-pick-on-map-button`} label={pickingOnMap ? "Tap the map now…" : "Pick on map"} active={!!pickingOnMap} color={C.amber} onPress={onPickOnMap} />
            ) : null}
            {id !== "destination" ? <Chip testID={`${id}-use-location-button`} label={locate.isPending ? "Locating…" : "Use my location"} active={false} onPress={() => locate.mutate()} disabled={locate.isPending} /> : null}
          </Row>
          {search.data ? (
            <View testID={`${id}-search-results`} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, overflow: "hidden" }}>
              {search.data.length === 0 ? <T v="small" style={{ padding: 12 }}>No places found — try a different name or pick on the map.</T> : null}
              {search.data.map((r, i) => (
                <Pressable
                  key={`${r.lat},${r.lng},${i}`}
                  testID={`${id}-search-result-${i}`}
                  onPress={() => {
                    onChange(resultToPlace(r));
                    search.reset();
                    setQ("");
                  }}
                  style={({ pressed }) => ({ padding: 12, backgroundColor: pressed ? tint(C.sky, 0.1) : C.input, borderTopWidth: i ? 1 : 0, borderTopColor: C.border })}
                >
                  <T v="h3">{r.name}</T>
                  <T v="tiny" lines={1}>{PLACE_TYPE_LABELS[r.place_type]} · {r.label}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
