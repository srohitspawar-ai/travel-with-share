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
import { isNearbyType, NEARBY, NEARBY_TYPES, type NearbyType, samePoint, useNearby } from "./useNearby";

const TYPES = Object.keys(PLACE_TYPE_LABELS) as PlaceType[];

export function reversePlace(p: GeoPoint) {
  return apiGet<PlaceResult>(`/geo/reverse?lat=${p.lat}&lng=${p.lng}`);
}

export function resultToPlace(r: PlaceResult): Place {
  return { label: r.name && !r.label.startsWith(r.name) ? `${r.name}, ${r.label}` : r.label, place_type: r.place_type, point: { lat: r.lat, lng: r.lng } };
}

export default function PlacePicker({ id, title, accent, value, onChange, pickingOnMap, onPickOnMap, near, showNearby = true }: { showNearby?: boolean; id: string; title: string; accent: string; value: Place | null; onChange: (p: Place | null) => void; pickingOnMap?: boolean; onPickOnMap?: () => void; near?: GeoPoint | null }) {
  const [q, setQ] = useState("");
  const search = useMutation({
    mutationFn: (query: string) => apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(query)}${near ? `&lat=${near.lat}&lng=${near.lng}` : ""}`),
    onError: (e) => toast.error(errorMessage(e, "Place search failed")),
  });
  const currentPlace = async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") throw new Error("denied");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return resultToPlace(await reversePlace({ lat: pos.coords.latitude, lng: pos.coords.longitude }));
  };
  const locate = useMutation({
    mutationFn: currentPlace,
    onSuccess: (p) => onChange(p),
    onError: () => toast.error("Could not read your location — allow location access or search instead"),
  });
  const nearby = useNearby(value, onChange);
  // A type tapped before there is any place to search around.
  const [wanted, setWanted] = useState<NearbyType | null>(null);

  const typedPlace = async (text: string) => {
    const [first] = await apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(text)}${near ? `&lat=${near.lat}&lng=${near.lng}` : ""}`);
    if (!first) throw new Error("No place found with that name");
    return resultToPlace(first);
  };

  const pickType = (type: PlaceType) => {
    search.reset();
    if (!isNearbyType(type)) {
      nearby.reset();
      if (value) onChange({ ...value, place_type: type });
      return;
    }
    setWanted(type);
    const here = nearby.around;
    const text = q.trim();
    if (here) {
      onChange({ ...here, ...value, place_type: type });
      nearby.find(type, async () => here);
    } else if (text.length >= 2) nearby.find(type, () => typedPlace(text));
    // Where you start is where you are; a destination has to be typed.
    else if (id !== "destination") nearby.find(type, currentPlace);
  };

  const run = () => {
    const text = q.trim();
    if (text.length < 2) return;
    if (wanted && showNearby) nearby.find(wanted, () => typedPlace(text));
    else search.mutate(text);
  };

  const clear = () => {
    nearby.reset();
    setWanted(null);
    setQ("");
    onChange(null);
  };
  const active = nearby.asked ?? value?.place_type ?? wanted;
  const needsCity = !value && wanted && id === "destination" && !nearby.loading && !nearby.message;

  return (
    <View style={{ gap: 8 }} testID={`place-picker-${id}`}>
      <Row>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent }} />
        <T v="h3">{title}</T>
      </Row>
      {value || showNearby ? (
        <View style={styles.wrapRow}>
          {(value ? TYPES : NEARBY_TYPES).map((t) => (
            <Chip key={t} testID={`${id}-type-${t}`} label={PLACE_TYPE_LABELS[t]} active={active === t} onPress={() => (showNearby ? pickType(t) : value && onChange({ ...value, place_type: t }))} />
          ))}
        </View>
      ) : null}
      {value ? (
        <View style={[styles.option, { borderColor: C.line, backgroundColor: C.input, gap: 10 }]}>
          <Row style={{ alignItems: "flex-start" }}>
            <Feather name="map-pin" size={16} color={accent} style={{ marginTop: 2 }} />
            <T testID={`${id}-selected-label`} style={{ flex: 1 }}>{value.label}</T>
            <Pressable testID={`${id}-clear-button`} accessibilityLabel="Change place" onPress={clear} hitSlop={10}>
              <Feather name="x" size={18} color={C.muted} />
            </Pressable>
          </Row>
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
      {nearby.loading ? <T v="tiny">Searching nearby…</T> : null}
      {needsCity ? <T v="tiny" testID={`${id}-nearby-hint`} color={C.sky}>{`Type a city or area above and press search to see its ${NEARBY[wanted].plural}.`}</T> : null}
      {nearby.message ? <T v="tiny" testID={`${id}-nearby-message`} color={C.amber}>{nearby.message}</T> : null}
      {nearby.list ? (
        <View testID={`${id}-nearby-list`} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, overflow: "hidden" }}>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
            {nearby.list.items.map((p, i) => (
              <Pressable key={`${p.lat},${p.lng}`} testID={`${id}-nearby-option-${i}`} onPress={() => nearby.choose(i)} style={{ padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.border, backgroundColor: samePoint(p, value) ? tint(C.sky, 0.15) : C.input }}>
                <T v="small">{`${p.name} · ${p.distance_km} km`}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}
