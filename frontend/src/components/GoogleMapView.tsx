/// <reference types="google.maps" />
// Google Maps version of MapView (used when VITE_GOOGLE_MAPS_BROWSER_API_KEY is set).
import { useEffect } from "react";
import { APIProvider, Map, useMap } from "@vis.gl/react-google-maps";
import { useScreenColour } from "@/lib/screenColour";
import type { GeoPoint } from "@/lib/types";
import type { MapCircle, MapLine, MapPoint } from "./LeafletMap";

export const GOOGLE_MAPS_BROWSER_KEY = (import.meta.env.VITE_GOOGLE_MAPS_BROWSER_API_KEY as string | undefined)?.trim() ?? "";

// Dark style matching the app's slate theme (plain styles: no Map ID needed).
const DARK: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#111827" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#94a3b8" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0b1120" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1f2937" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#334155" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0c1a2e" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "transit.station.airport", elementType: "labels", stylers: [{ visibility: "on" }] },
  { featureType: "transit.station.rail", elementType: "labels", stylers: [{ visibility: "on" }] },
];

function Overlays({ points, circles, lines, onMapClick }: { points: MapPoint[]; circles: MapCircle[]; lines: MapLine[]; onMapClick?: (p: GeoPoint) => void }) {
  const map = useMap();
  const key = JSON.stringify([points, circles, lines]);

  useEffect(() => {
    if (!map) return;
    const made: { setMap: (m: google.maps.Map | null) => void }[] = [];
    for (const c of circles)
      made.push(new google.maps.Circle({ map, center: c.center, radius: c.radius_m, strokeColor: c.color, strokeWeight: 1.5, fillColor: c.color, fillOpacity: 0.12, clickable: false }));
    for (const l of lines)
      made.push(
        new google.maps.Polyline({
          map,
          path: l.coords.map(([lng, lat]) => ({ lat, lng })),
          strokeColor: l.color,
          strokeOpacity: l.dashed ? 0 : 0.9,
          strokeWeight: 4,
          clickable: false,
          icons: l.dashed ? [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, strokeColor: l.color, scale: 3 }, offset: "0", repeat: "14px" }] : undefined,
        }),
      );
    for (const p of points)
      made.push(
        new google.maps.Marker({
          map,
          position: p.point,
          title: p.label,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: p.color, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2 },
        }),
      );
    const bounds = new google.maps.LatLngBounds();
    let n = 0;
    points.forEach((p) => { bounds.extend(p.point); n++; });
    lines.forEach((l) => l.coords.forEach(([lng, lat]) => { bounds.extend({ lat, lng }); n++; }));
    if (n === 1) { map.setCenter(bounds.getCenter()); map.setZoom(14); }
    else if (n > 1) map.fitBounds(bounds, 28);
    return () => made.forEach((o) => o.setMap(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  useEffect(() => {
    if (!map || !onMapClick) return;
    const l = map.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && onMapClick({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
    return () => l.remove();
  }, [map, onMapClick]);
  return null;
}

const BRIGHT = DARK.filter((s) => s.elementType === "labels");

export default function GoogleMapView({ points, circles, lines, onMapClick }: { points: MapPoint[]; circles: MapCircle[]; lines: MapLine[]; onMapClick?: (p: GeoPoint) => void }) {
  const bright = useScreenColour() === "bright";
  return (
    <APIProvider apiKey={GOOGLE_MAPS_BROWSER_KEY} region="IN" language="en">
      <Map
        className="h-full w-full"
        defaultCenter={{ lat: 20.5937, lng: 78.9629 }}
        defaultZoom={5}
        gestureHandling="cooperative"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
        styles={bright ? BRIGHT : DARK}
        data-testid="google-map"
      >
        <Overlays points={points} circles={circles} lines={lines} onMapClick={onMapClick} />
      </Map>
    </APIProvider>
  );
}
