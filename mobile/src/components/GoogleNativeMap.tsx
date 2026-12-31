// Native map: Google Maps on Android (react-native-maps). Used in Expo Go (its own key) and in
// installed builds that were built with GOOGLE_MAPS_ANDROID_API_KEY; otherwise the app keeps
// the OpenStreetMap WebView (MapView.tsx) so the map never shows up blank.
import { useEffect, useMemo, useRef } from "react";
import { Platform, View } from "react-native";
import NativeMap, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import Constants from "expo-constants";
import { isExpoGo } from "@/lib/push";
import { C, useScreenColour } from "@/lib/theme";
import type { GeoPoint } from "@/lib/types";
import type { MapCircle, MapLine, MapPoint } from "./MapView";

export const nativeGoogleMaps =
  Platform.OS === "android" && (isExpoGo || Boolean((Constants.expoConfig?.extra as { googleMapsNative?: boolean } | undefined)?.googleMapsNative));

const DARK = [
  { elementType: "geometry", stylers: [{ color: "#111827" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#94a3b8" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0b1120" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1f2937" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#334155" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0c1a2e" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
];

const BRIGHT = DARK.filter((s) => s.elementType === "labels");

const ll = (p: GeoPoint) => ({ latitude: p.lat, longitude: p.lng });

export default function GoogleNativeMap({ points, circles, lines, onMapClick, height, testID, highlight }: { points: MapPoint[]; circles: MapCircle[]; lines: MapLine[]; onMapClick?: (p: GeoPoint) => void; height: number; testID: string; highlight?: boolean }) {
  const ref = useRef<NativeMap>(null);
  const bright = useScreenColour() === "bright";
  const coords = useMemo(() => [...points.map((p) => ll(p.point)), ...lines.flatMap((l) => l.coords.map(([lng, lat]) => ({ latitude: lat, longitude: lng })))], [points, lines]);
  const fit = () => {
    if (!ref.current || coords.length === 0) return;
    if (coords.length === 1) ref.current.animateToRegion({ ...coords[0], latitudeDelta: 0.02, longitudeDelta: 0.02 }, 300);
    else ref.current.fitToCoordinates(coords, { edgePadding: { top: 32, right: 32, bottom: 32, left: 32 }, animated: true });
  };
  useEffect(fit, [coords]);

  return (
    <View testID={testID} style={{ height, borderRadius: 20, overflow: "hidden", borderWidth: highlight ? 2 : 1, borderColor: highlight ? C.amber : C.border }}>
      <NativeMap
        ref={ref}
        provider={PROVIDER_GOOGLE}
        style={{ flex: 1 }}
        customMapStyle={bright ? BRIGHT : DARK}
        initialRegion={{ latitude: 20.5937, longitude: 78.9629, latitudeDelta: 25, longitudeDelta: 25 }}
        onMapReady={fit}
        onPress={onMapClick ? (e) => onMapClick({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude }) : undefined}
        toolbarEnabled={false}
        showsPointsOfInterests={false}
      >
        {circles.map((c, i) => (
          <Circle key={`c${i}`} center={ll(c.center)} radius={c.radius_m} strokeColor={c.color} strokeWidth={1.5} fillColor={`${c.color}1F`} />
        ))}
        {lines.map((l, i) => (
          <Polyline key={`l${i}`} coordinates={l.coords.map(([lng, lat]) => ({ latitude: lat, longitude: lng }))} strokeColor={l.color} strokeWidth={4} lineDashPattern={l.dashed ? [8, 8] : undefined} />
        ))}
        {points.map((p, i) => (
          <Marker key={`p${i}`} coordinate={ll(p.point)} title={p.label} pinColor={p.color} />
        ))}
      </NativeMap>
    </View>
  );
}
