import { useEffect, useState } from "react";
import { AppState, Linking, View } from "react-native";
import * as Location from "expo-location";
import { useKeepAwake } from "expo-keep-awake";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPost } from "@/lib/api";
import type { ParcelSummary } from "@/lib/goods";
import { C, useScreenColour } from "@/lib/theme";
import { Btn, T } from "../ui";

const MIN_GAP = 10_000; // never sent more often than this
const SEND_EVERY = 15_000; // and this often even when parked
const KeepOn = () => { useKeepAwake(); return null; };

/** Sends the phone's place while `on`, only while the app is open on the screen. */
export function useSendPlace(on: boolean, path: string) {
  const [denied, setDenied] = useState(false);
  const [round, setRound] = useState(0);
  // Coming back from the phone settings is a new try.
  useEffect(() => { const s = AppState.addEventListener("change", (st) => st === "active" && setRound((n) => n + 1)); return () => s.remove(); }, []);
  useEffect(() => {
    if (!on) return;
    let ended = false, sentAt = 0;
    let watch: Location.LocationSubscription | null = null;
    const got = (p: Location.LocationObject) => {
      if (ended || Date.now() - sentAt < MIN_GAP) return;
      sentAt = Date.now();
      apiPost(path, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 0 }).catch(() => undefined);
    };
    void (async () => {
      const ok = (await Location.requestForegroundPermissionsAsync().catch(() => null))?.granted ?? false;
      if (ended) return;
      setDenied(!ok);
      if (!ok) return;
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: SEND_EVERY, distanceInterval: 0 }, got).catch(() => null);
      if (ended) w?.remove(); else watch = w;
    })();
    const timer = setInterval(() => { void Location.getLastKnownPositionAsync({ maxAge: 60_000 }).then((p) => p && got(p)).catch(() => undefined); }, SEND_EVERY);
    return () => { ended = true; clearInterval(timer); watch?.remove(); };
  }, [on, path, round]);
  return denied;
}

/** While a carrier has a parcel on board, the app sends the truck's place to those senders. It can be stopped. */
export default function TruckTracker() {
  "use no memo"; // its colours change while it stays open
  const insets = useSafeAreaInsets();
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: (q) => (q.state.data?.some((p) => p.status === "picked") ? 30_000 : false) });
  const onBoard = !!parcels.data?.some((p) => !p.mine && p.status === "picked");
  const [stopped, setStopped] = useState(false);
  const colour = useScreenColour();
  const on = onBoard && !stopped;
  const denied = useSendPlace(on, "/goods/location");
  if (!onBoard) return null;
  const good = on && !denied;
  return (
    <View key={colour} testID="truck-tracker" style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8 + insets.bottom, borderTopWidth: 1, borderTopColor: good ? C.emerald : C.rose, backgroundColor: good ? C.emeraldBox : C.roseBox }}>
      {on ? <KeepOn /> : null}
      <Feather name="map-pin" size={20} color={good ? C.emeraldText : C.roseText} />
      <T v="tiny" color={C.text} style={{ flex: 1 }}>{denied ? "Location is blocked. Allow it so the sender can track the parcel." : on ? "Sharing live location with the sender. Keep this app open." : "Live location is off. The sender cannot track the parcel."}</T>
      <Btn testID="truck-tracker-toggle" variant="outline" label={denied ? "Settings" : on ? "Stop" : "Start"} onPress={() => (denied ? void Linking.openSettings() : setStopped(!stopped))} />
    </View>
  );
}
