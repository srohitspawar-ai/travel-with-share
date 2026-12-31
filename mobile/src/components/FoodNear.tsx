import { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiPost, apiPut } from "@/lib/api";
import { fits, FOODS, googleFood, matchesFood, VEG_TEXT, type Veg, type VegChoice } from "@/lib/food";
import { errorMessage } from "@/lib/format";
import { countText, type HelpPlace } from "@/lib/roadHelp";
import { C, tint, themed } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { openUrl, Segments, Stars, type IconName } from "./bits";
import PlaceCard from "./PlaceCard";
import { Btn, Card, Chip, Field, Row, styles, T } from "./ui";

interface StarInfo { average: number; people: number; mine: number | null }
type StarMap = Record<string, StarInfo>;
/** With fewer places than this, choosing "4 stars" would only show an empty list. */
const ENOUGH_STARS = 5;
const PAGE = 20;
const TONE: Record<Veg | "unknown", [string, string]> = themed(() => ({ pure: [C.emerald, C.emeraldText], both: [C.amber, C.amberText], some: [C.emerald, C.emeraldText], non: [C.rose, C.roseText], unknown: [C.dim, C.soft] }));

function VegBadge({ veg }: { veg: Veg | null | undefined }) {
  const [base, fg] = TONE[veg ?? "unknown"];
  return <View style={{ borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: tint(base, 0.16) }}><T v="small" color={fg}>{veg ? VEG_TEXT[veg] : "Not known"}</T></View>;
}

function GiveStars({ place, stars }: { place: HelpPlace; stars?: StarInfo }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const give = useMutation({
    mutationFn: (n: number) => apiPut<StarInfo>("/food/stars", { place_id: place.id, name: place.name.slice(0, 120), stars: n }),
    onSuccess: () => { toast.success("Thank you. Your stars are saved."); setOpen(false); },
    onError: (e) => toast.error(errorMessage(e, "Could not save your stars. Try again.")),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["food-stars"] }),
  });
  if (!open) return <Btn testID="give-stars" variant="outline" label={stars?.mine ? `You gave ${stars.mine} ${stars.mine === 1 ? "star" : "stars"}. Change` : "Ate here? Give stars"} onPress={() => setOpen(true)} />;
  return <Stars id="give" n={give.isPending ? give.variables : (stars?.mine ?? 0)} size={32} onPick={(n) => !give.isPending && give.mutate(n)} />;
}

/** Food near the road: search, veg or non-veg, stars. `places` is missing while the search runs or after it failed. */
export default function FoodNear({ places, icon, color, km, near, full }: { places?: HelpPlace[]; icon: IconName; color: string; km: number; near?: string; full?: string }) {
  const [typed, setTyped] = useState("");
  const [veg, setVeg] = useState<VegChoice>("all");
  const [least, setLeast] = useState(0);
  const [show, setShow] = useState(PAGE);
  const ids = [...new Set((places ?? []).flatMap((p) => (p.id ? [p.id] : [])))];
  const q = useQuery({ queryKey: ["food-stars", ids], queryFn: () => apiPost<StarMap>("/food/stars/find", { ids }), enabled: ids.length > 0, staleTime: 60_000, retry: 1 });
  const stars: StarMap = q.data ?? {};
  const canFilter = Object.keys(stars).length >= ENOUGH_STARS;
  const min = canFilter ? least : 0;
  const found = (places ?? []).filter((p) => matchesFood(p, typed) && fits(p.veg, veg) && (!min || (!!p.id && (stars[p.id]?.average ?? 0) >= min)));
  const pick = <V,>(set: (v: V) => void) => (v: V) => { set(v); setShow(PAGE); };
  const search = pick(setTyped);
  return (
    <View style={{ gap: 12 }} testID="food-near">
      <Field testID="food-search" placeholder="Search food or hotel name" value={typed} onChangeText={search} maxLength={60} returnKeyType="search" clearButtonMode="while-editing" />
      <View style={styles.wrapRow}>{FOODS.map((f) => <Chip key={f.name} testID="food-chip" label={f.name} active={typed === f.name} onPress={() => search(typed === f.name ? "" : f.name)} />)}</View>
      <Segments id="veg" value={veg} onChange={pick(setVeg)} options={[["all", "All"], ["veg", "Veg"], ["non", "Non-veg"]]} />
      {canFilter ? <Card style={{ paddingVertical: 8 }}><Row style={{ justifyContent: "space-between" }}><Stars id="least" n={least} size={28} onPick={(n) => pick(setLeast)(n === least ? 0 : n)} /><T v="small" color={C.text}>{!least ? "Any stars" : least === 5 ? "Only 5" : `${least} or more`}</T></Row></Card> : null}
      {found.length ? <T v="small" testID="help-count">{countText(found.length, km, near)}</T> : null}
      {found.slice(0, show).map((p, i) => {
        const s = p.id ? stars[p.id] : undefined;
        return <PlaceCard key={`${p.lat},${p.lng}`} place={p} from={near} index={i} icon={icon} color={color} dark number badge={<><VegBadge veg={p.veg} />{s ? <Row gap={4}><Stars n={s.average} /><T v="small">{`${s.average.toFixed(1)} from ${s.people} ${s.people === 1 ? "person" : "people"}`}</T></Row> : null}</>}>{p.id ? <GiveStars place={p} stars={s} /> : null}</PlaceCard>;
      })}
      {found.length > show ? <Btn testID="food-more" variant="outline" big label="Show more" onPress={() => setShow(show + PAGE)} /> : null}
      {places?.length && !found.length ? <Card><T v="small" testID="food-none" color={C.text}>{`Nothing like this on our map within ${km} km. Try a bigger distance, or Google Maps below.`}</T></Card> : null}
      <Btn testID="food-google" variant="outline" icon="external-link" label="Search in Google Maps" onPress={() => openUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(googleFood(typed, veg, full))}`)} />
    </View>
  );
}
