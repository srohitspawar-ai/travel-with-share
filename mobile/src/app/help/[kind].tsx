import { useState } from "react";
import { Linking } from "react-native";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import * as Location from "expo-location";
import { useQuery } from "@tanstack/react-query";
import { openUrl, Segments } from "@/components/bits";
import FoodNear from "@/components/FoodNear";
import NearPlace, { type Near } from "@/components/NearPlace";
import PlaceCard from "@/components/PlaceCard";
import { Btn, Card, Loading, Screen, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { isRough, roughText } from "@/lib/fix";
import { FUEL, HELP } from "@/lib/helpKinds";
import { countText, findHelp, photosUrl, USUAL_KM, widerThan } from "@/lib/roadHelp";
import { C } from "@/lib/theme";
import type { PlaceResult } from "@/lib/types";
import { useDebounced } from "@/lib/useDebounced";

const PAGE = 20;

async function whereNow() {
  if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error("denied");
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 15_000));
  const p = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), late]).catch(async () => {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 600_000 });
    if (!last) throw new Error("no place");
    return last;
  });
  return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
}

export default function RoadHelpList() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const router = useRouter();
  const k = HELP.find((x) => x.kind === kind);
  const [near, setNear] = useState<Near | null>(null);
  const [km, setKm] = useState<number | null>(null); // null: nobody changed it
  const [show, setShow] = useState(PAGE);
  const asked = useDebounced(km, 700);
  const here = useQuery({ queryKey: ["help-here"], queryFn: whereNow, retry: false, staleTime: 60_000, gcTime: 60_000, enabled: !near });
  const mine = near ? undefined : here.data;
  const at = near ?? mine;
  const spot = at && `${at.lat.toFixed(4)},${at.lng.toFixed(4)}`;
  const search = useQuery({ queryKey: ["help", kind, spot, asked], queryFn: () => findHelp(k!.kind, at!.lat, at!.lng, asked), enabled: !!k && !!at, retry: false, staleTime: 300_000 });
  const area = useQuery({ queryKey: ["help-area", spot], queryFn: () => apiGet<PlaceResult>(`/geo/reverse?lat=${at!.lat}&lng=${at!.lng}`), enabled: !!mine, retry: false, staleTime: 300_000 });
  if (!k) return <Redirect href={"/help" as Href} />;
  const noPlace = !near && here.isError && !here.isFetching;
  const locating = !near && here.isFetching;
  const looking = locating || search.isFetching || km !== asked;
  const places = looking || noPlace ? undefined : search.data?.places;
  const shownKm = km ?? search.data?.km ?? USUAL_KM;
  const wider = widerThan(shownKm);
  const full = near ? near.label.split(", ").slice(0, 3).join(", ") : undefined;
  const chooseNear = (n: Near | null) => { setNear(n); setShow(PAGE); if (!n && here.isError) void here.refetch(); };
  const chooseKm = (n: number) => { setKm(n); setShow(PAGE); };
  return (
    <Screen testID="help-list-screen">
      <Stack.Screen options={{ title: near ? k.list.replace("near you", `near ${near.name}`) : k.list }} />
      {k.tab ? <Segments id="fuel" options={FUEL.map((f) => [f.kind, f.tab!] as const)} value={k.kind} onChange={(f) => { setShow(PAGE); router.setParams({ kind: f }); }} /> : null}
      {kind === "hospital" ? <Btn testID="help-list-112" big variant="danger" icon="phone" label="Someone hurt? Call 112" onPress={() => openUrl("tel:112")} style={{ backgroundColor: "#E11D48" }} /> : null}
      <NearPlace near={near} spot={at} me={mine && area.data && area.data.name !== "Pinned location" ? area.data.name : null} km={shownKm} onNear={chooseNear} onKm={chooseKm} />
      {mine && isRough(mine.accuracy) ? <T v="small" color={C.amberText}>{`Your location is ${roughText(mine.accuracy)}.`}</T> : null}
      {looking ? <><Loading /><T v="small" testID="help-looking" style={{ textAlign: "center" }}>{locating ? "Finding where you are…" : near ? `Searching near ${near.name}…` : "Searching near you…"}</T></> : null}
      {!looking && (noPlace || search.isError) ? (
        <Card tone={C.amber} testID="help-error">
          <T v="small" color={C.text}>{noPlace ? "We cannot see where you are. Turn on location and allow it for this app, or tap Change and type a place." : "The search did not work. Check your internet and try again."}</T>
          <Btn testID="help-again" label="Try again" onPress={() => void (noPlace ? here.refetch() : search.refetch())} />
          {noPlace ? <Btn label="Open phone settings" variant="outline" onPress={() => void Linking.openSettings()} /> : null}
        </Card>
      ) : null}
      {places?.length === 0 ? <Card testID="help-none"><T v="small" color={C.text}>{`Our map has none within ${shownKm} km. Google Maps may know more.`}</T>{wider ? <Btn testID="help-wider" label={`Look within ${wider} km`} onPress={() => chooseKm(wider)} /> : null}</Card> : null}
      {places?.length && km === null && shownKm > USUAL_KM ? <T v="small" color={C.amberText}>{`None within ${USUAL_KM} km, so we looked further.`}</T> : null}
      {kind === "food" ? noPlace ? null : <FoodNear places={places} km={shownKm} near={near?.name} full={full} icon={k.icon} color={k.color} /> : (
        <>
          {places?.length ? <T v="small" testID="help-count">{countText(places.length, shownKm, near?.name)}</T> : null}
          {places?.slice(0, show).map((p, i) => <PlaceCard key={`${p.lat},${p.lng}`} place={p} from={near?.name} index={i} icon={k.icon} color={k.color} dark={k.dark} number={kind === "hotel"}>
            {kind === "hotel" ? <Btn testID={`help-photos-${i}`} variant="outline" icon="image" label="See photos on Google" onPress={() => openUrl(photosUrl(p))} /> : null}
          </PlaceCard>)}
          {places && places.length > show ? <Btn testID="help-more" variant="outline" big label="Show more" onPress={() => setShow(show + PAGE)} /> : null}
        </>
      )}
      {kind !== "food" || noPlace ? <Btn testID="help-google" variant="outline" icon="external-link" label="Search in Google Maps" onPress={() => openUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${k.google ?? k.title} near ${full ?? "me"}`)}`)} /> : null}
      {places?.length ? <T v="tiny">A place may be closed or may have moved. Call first when there is a number. Places from OpenStreetMap.</T> : null}
    </Screen>
  );
}
