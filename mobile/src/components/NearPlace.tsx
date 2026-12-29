import { useState } from "react";
import { Pressable, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { MAX_KM, toKm } from "@/lib/roadHelp";
import { C } from "@/lib/theme";
import type { GeoPoint, PlaceResult } from "@/lib/types";
import { useDebounced } from "@/lib/useDebounced";
import { LinkRow, Rows, Sheet } from "./bits";
import { Btn, Field, Loading, Row, styles, T } from "./ui";

export interface Near { name: string; label: string; lat: number; lng: number }

function Chooser({ spot, onPick }: { spot?: GeoPoint; onPick: (n: Near | null) => void }) {
  const [q, setQ] = useState("");
  const typed = useDebounced(q.trim(), 350);
  const bias = spot ? `&lat=${spot.lat}&lng=${spot.lng}` : "";
  // Suggestions are quick but know fewer names, so the full search is asked when they have none.
  const found = useQuery({
    queryKey: ["help-place", typed.toLowerCase(), bias],
    queryFn: async () => {
      const get = (way: string) => apiGet<PlaceResult[]>(`/geo/${way}?q=${encodeURIComponent(typed)}${bias}`);
      const quick = await get("suggest").catch(() => []);
      return quick.length ? quick : get("search");
    },
    enabled: typed.length >= 3, staleTime: 300_000, retry: false,
  });
  const waiting = q.trim().length >= 3 && (typed !== q.trim() || found.isFetching);
  return (
    <>
      <Field testID="near-input" autoFocus value={q} onChangeText={setQ} placeholder="Type a place, like Kharadi Pune" maxLength={100} returnKeyType="search" />
      <Btn testID="near-me" variant="outline" icon="crosshair" label="Use my location" onPress={() => onPick(null)} />
      {waiting ? <Loading /> : null}
      {!waiting && typed.length >= 3 ? (
        <>
          {found.data?.length ? <Rows>{found.data.map((r, i) => <LinkRow key={`${r.lat},${r.lng},${i}`} first={!i} testID={`near-result-${i}`} title={r.name} text={r.label} onPress={() => onPick({ name: r.name, label: r.label, lat: r.lat, lng: r.lng })} />)}</Rows> : null}
          {found.data?.length === 0 ? <T v="small">No place with this name. Check the spelling, or add the city.</T> : null}
          {found.isError ? <><T v="small" color={C.amberText}>Place search did not work.</T><Btn label="Try again" variant="outline" onPress={() => void found.refetch()} /></> : null}
        </>
      ) : null}
    </>
  );
}

/** Around which place, and how far. The page keeps the answers; `me` is the name of the area the phone is in. */
export default function NearPlace({ near, me, spot, km, onNear, onKm }: { near: Near | null; me?: string | null; spot?: GeoPoint; km: number; onNear: (n: Near | null) => void; onKm: (km: number) => void }) {
  const [open, setOpen] = useState(false);
  // Only while the box is being typed in, so it can be empty for a moment.
  const [typed, setTyped] = useState<string | null>(null);
  const step = (by: number) => { setTyped(null); onKm(Math.min(MAX_KM, Math.max(1, km + by))); };
  return (
    <View testID="near-place" style={{ gap: 12 }}>
      <View style={{ gap: 6 }}>
        <T v="small">Search near</T>
        <Pressable testID="near-open" accessibilityRole="button" onPress={() => setOpen(true)} style={[styles.inputWrap, { minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, gap: 10 }]}>
          <Feather name="map-pin" size={20} color={C.sky} />
          <View style={{ flex: 1 }}><T v="h3">{near ? near.name : "My location"}</T>{near || me ? <T v="tiny" lines={1}>{near ? near.label : `Near ${me}`}</T> : null}</View>
          <T v="small" color={C.skyText}>Change</T>
        </Pressable>
      </View>
      <View style={{ gap: 6 }}>
        <T v="small">How far, in km</T>
        <Row>
          <Btn testID="km-less" label="−" accessibilityLabel="1 km less" variant="outline" big disabled={km <= 1} onPress={() => step(-1)} style={{ width: 56 }} />
          <Field testID="km" value={typed ?? String(km)} selectTextOnFocus keyboardType="number-pad" returnKeyType="done" maxLength={3} suffix="km" onBlur={() => setTyped(null)} style={{ flex: 1 }}
            onChangeText={(v) => { const t = v.replace(/\D/g, ""); setTyped(t); const n = toKm(t); if (n) onKm(n); }} />
          <Btn testID="km-more" label="+" accessibilityLabel="1 km more" variant="outline" big disabled={km >= MAX_KM} onPress={() => step(1)} style={{ width: 56 }} />
        </Row>
        {typed !== null && Number(typed) > MAX_KM ? <T v="small" color={C.amberText}>{`The most is ${MAX_KM} km.`}</T> : null}
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Search near">{open ? <Chooser spot={spot} onPick={(n) => { onNear(n); setOpen(false); }} /> : null}</Sheet>
    </View>
  );
}
