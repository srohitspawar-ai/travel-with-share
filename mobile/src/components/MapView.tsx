// OpenStreetMap + Leaflet inside a WebView (no map API key needed; same tiles as the website).
import { createElement, useMemo } from "react";
import { Platform, View } from "react-native";
import { WebView } from "react-native-webview";
import { C } from "@/lib/theme";
import GoogleNativeMap, { nativeGoogleMaps } from "./GoogleNativeMap";
import type { GeoPoint } from "@/lib/types";

export interface MapPoint {
  point: GeoPoint;
  color: string;
  label: string;
}
export interface MapCircle {
  center: GeoPoint;
  radius_m: number;
  color: string;
}
export interface MapLine {
  coords: number[][]; // [[lng, lat]]
  color: string;
  dashed?: boolean;
}

function html(points: MapPoint[], circles: MapCircle[], lines: MapLine[], clickable: boolean): string {
  const data = JSON.stringify({ points, circles, lines, clickable });
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#m{margin:0;height:100%;background:#0F172A}.leaflet-control-attribution{font-size:9px}</style></head>
<body><div id="m"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
var d=${data};var map=L.map('m',{zoomControl:true,attributionControl:true}).setView([20.5937,78.9629],5);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
var b=[];
d.circles.forEach(function(c){L.circle([c.center.lat,c.center.lng],{radius:c.radius_m,color:c.color,fillColor:c.color,fillOpacity:.12,weight:1.5}).addTo(map);});
d.lines.forEach(function(l){var p=l.coords.map(function(x){return [x[1],x[0]]});b=b.concat(p);L.polyline(p,{color:l.color,weight:4,opacity:.9,dashArray:l.dashed?'6 8':null}).addTo(map);});
d.points.forEach(function(p){b.push([p.point.lat,p.point.lng]);L.circleMarker([p.point.lat,p.point.lng],{radius:7,color:'#fff',weight:2,fillColor:p.color,fillOpacity:1}).bindTooltip(p.label).addTo(map);});
if(b.length===1)map.setView(b[0],14);else if(b.length>1)map.fitBounds(b,{padding:[28,28]});
function send(m){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else if(window.parent)window.parent.postMessage(m,'*');}
if(d.clickable)map.on('click',function(e){send(JSON.stringify({lat:e.latlng.lat,lng:e.latlng.lng}));});
</script></body></html>`;
}

export default function MapView({ points = [], circles = [], lines = [], onMapClick, height = 220, testID = "map-view", highlight }: { points?: MapPoint[]; circles?: MapCircle[]; lines?: MapLine[]; onMapClick?: (p: GeoPoint) => void; height?: number; testID?: string; highlight?: boolean }) {
  const source = useMemo(() => (nativeGoogleMaps ? "" : html(points, circles, lines, !!onMapClick)), [points, circles, lines, onMapClick]);
  if (nativeGoogleMaps) return <GoogleNativeMap points={points} circles={circles} lines={lines} onMapClick={onMapClick} height={height} testID={testID} highlight={highlight} />;
  const onMessage = (raw: string) => {
    try {
      const p = JSON.parse(raw) as GeoPoint;
      if (typeof p.lat === "number") onMapClick?.(p);
    } catch {
      // ignore unrelated messages
    }
  };
  return (
    <View testID={testID} style={{ height, borderRadius: 20, overflow: "hidden", borderWidth: highlight ? 2 : 1, borderColor: highlight ? C.amber : C.border, backgroundColor: C.input }}>
      {Platform.OS === "web" ? (
        createElement("iframe", { srcDoc: source, style: { border: 0, width: "100%", height: "100%" }, title: "map" })
      ) : (
        <WebView
          originWhitelist={["*"]}
          source={{ html: source, baseUrl: process.env.EXPO_PUBLIC_BACKEND_URL ?? "" }}
          onMessage={(e) => onMessage(e.nativeEvent.data)}
          style={{ backgroundColor: C.input }}
          scrollEnabled={false}
          nestedScrollEnabled
        />
      )}
    </View>
  );
}
