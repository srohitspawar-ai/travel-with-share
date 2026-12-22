import { Pressable, View } from "react-native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiPost } from "@/lib/api";
import { currencySymbol, errorMessage, formatMoney, MODE_LABELS } from "@/lib/format";
import { C, F, tint } from "@/lib/theme";
import { useDebounced } from "@/lib/useDebounced";
import type { FareInput, FarePassenger, FareResult, RideMode } from "@/lib/types";
import { Chip, Field, Loading, Notice, Row, styles, T } from "./ui";

const MODES: RideMode[] = ["own_car", "ola", "uber", "rapido", "other"];

export function defaultFareInput(): FareInput {
  return {
    mode: "own_car",
    currency: "INR",
    trip_distance_km: 20,
    booked_fare: null,
    fuel_cost_per_km: 8,
    tolls: 0,
    waiting_minutes: 0,
    waiting_rate_per_min: 2,
    extra_distance_km: 0,
    extra_rate_per_km: 10,
    split_method: "distance",
    fare_is_estimate: false,
    passengers: [
      { name: "You", distance_km: 20, pays_detour: false, pays_waiting: false },
      { name: "Co-traveller", distance_km: 20, pays_detour: true, pays_waiting: false },
    ],
  };
}

const num = (t: string) => {
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

function NumField({ id, label, value, onChange, suffix }: { id: string; label: string; value: number | null; onChange: (n: number) => void; suffix?: string }) {
  return <Field testID={`fare-input-${id}`} label={label} keyboardType="decimal-pad" mono suffix={suffix} defaultValue={value == null ? "" : String(value)} onChangeText={(t) => onChange(num(t))} style={{ flex: 1 }} />;
}

function Check({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} hitSlop={6}>
      <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: value ? C.sky : C.line, backgroundColor: value ? C.sky : "transparent", alignItems: "center", justifyContent: "center" }}>
        {value ? <Feather name="check" size={13} color="#fff" /> : null}
      </View>
      <T v="tiny" color={C.text}>{label}</T>
    </Pressable>
  );
}

export function useFareResult(input: FareInput) {
  const debounced = useDebounced(input, 350);
  const q = useQuery({ queryKey: ["fare-calc", debounced], queryFn: () => apiPost<FareResult>("/fare/calculate", debounced), placeholderData: keepPreviousData, retry: false });
  const stale = q.isPlaceholderData || q.isFetching || JSON.stringify(debounced) !== JSON.stringify(input);
  return { ...q, stale };
}

export function FareResultView({ result, testID = "fare-result" }: { result: FareResult; testID?: string }) {
  const c = result.currency;
  return (
    <View testID={testID} style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderRadius: 14, borderWidth: 1, borderColor: tint(C.emerald, 0.35), backgroundColor: tint(C.emerald, 0.1), padding: 14 }}>
        <View>
          <T v="label" color={C.emeraldText}>Total trip cost</T>
          <T v="h1" testID={`${testID}-total`}>{formatMoney(result.total, c)}</T>
        </View>
        <T v="tiny" style={{ textAlign: "right" }}>{`Equal split\n${formatMoney(result.per_person_equal, c)} / person`}</T>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {([[result.base_source, result.base_cost], ["Tolls & parking", result.tolls], ["Extra route distance", result.detour_cost], ["Waiting charges", result.waiting_cost]] as const).map(([k, v]) => (
          <View key={k} style={{ flexBasis: "47%", flexGrow: 1, borderWidth: 1, borderColor: C.border, backgroundColor: C.input, borderRadius: 10, padding: 10 }}>
            <T v="tiny" lines={1}>{k}</T>
            <T v="mono">{formatMoney(v, c)}</T>
          </View>
        ))}
      </View>
      <View style={{ borderWidth: 1, borderColor: C.border, borderRadius: 14, overflow: "hidden" }}>
        {result.shares.map((s, i) => (
          <View key={i} testID={`${testID}-share-${i}`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 12, backgroundColor: C.input, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
            <View style={{ flex: 1 }}>
              <T v="h3" lines={1}>{s.name}</T>
              <T v="tiny">
                {`trip ${formatMoney(s.trip_share, c)} · tolls ${formatMoney(s.toll_share, c)}${s.detour_charge > 0 ? ` · detour ${formatMoney(s.detour_charge, c)}` : ""}${s.waiting_charge > 0 ? ` · waiting ${formatMoney(s.waiting_charge, c)}` : ""}`}
              </T>
            </View>
            <T v="h2" color={C.skyText} testID={`${testID}-share-${i}-total`}>{formatMoney(s.total, c)}</T>
          </View>
        ))}
      </View>
      {result.notes.map((n) => (
        <T key={n} v="tiny">• {n}</T>
      ))}
    </View>
  );
}

/** Controlled fare form. `lockMode` keeps the ride type fixed when editing an agreed ride. `formKey` remounts inputs when the value is replaced from outside. */
export default function FareCalculatorForm({ value, onChange, lockMode = false, formKey = "fare" }: { value: FareInput; onChange: (v: FareInput) => void; lockMode?: boolean; formKey?: string }) {
  const sym = currencySymbol(value.currency);
  const set = <K extends keyof FareInput>(k: K, v: FareInput[K]) => onChange({ ...value, [k]: v });
  const setP = (i: number, patch: Partial<FarePassenger>) => set("passengers", value.passengers.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <View style={{ gap: 14 }} testID="fare-form" key={formKey}>
      <T v="h3">Ride type</T>
      <View style={styles.wrapRow}>
        {MODES.map((m) => (
          <Chip key={m} testID={`fare-mode-${m}`} label={MODE_LABELS[m]} active={value.mode === m} disabled={lockMode && value.mode !== m} onPress={() => onChange({ ...value, mode: m, booked_fare: m === "own_car" ? null : value.booked_fare ?? 500, fuel_cost_per_km: m === "own_car" ? value.fuel_cost_per_km ?? 8 : null })} />
        ))}
      </View>
      <Row style={{ alignItems: "flex-start" }}>
        <NumField id="trip-distance" label="Trip distance" value={value.trip_distance_km} onChange={(n) => set("trip_distance_km", n)} suffix="km" />
        {value.mode === "own_car" ? (
          <NumField key="fuel" id="fuel-cost" label="Fuel cost" value={value.fuel_cost_per_km} onChange={(n) => set("fuel_cost_per_km", n)} suffix={`${sym}/km`} />
        ) : (
          <NumField key="fare" id="booked-fare" label={`${value.fare_is_estimate ? "Estimated" : "Booked"} ${MODE_LABELS[value.mode]} fare`} value={value.booked_fare} onChange={(n) => set("booked_fare", n)} suffix={sym} />
        )}
      </Row>
      <Row style={{ alignItems: "flex-start" }}>
        <NumField id="tolls" label="Tolls & parking" value={value.tolls} onChange={(n) => set("tolls", n)} suffix={sym} />
        <NumField id="extra-distance" label="Extra route distance" value={value.extra_distance_km} onChange={(n) => set("extra_distance_km", n)} suffix="km" />
      </Row>
      <Row style={{ alignItems: "flex-start" }}>
        <NumField id="extra-rate" label="Extra distance rate" value={value.extra_rate_per_km} onChange={(n) => set("extra_rate_per_km", n)} suffix={`${sym}/km`} />
        <NumField id="waiting-minutes" label="Waiting time" value={value.waiting_minutes} onChange={(n) => set("waiting_minutes", n)} suffix="min" />
      </Row>
      <Row style={{ alignItems: "flex-start" }}>
        <NumField id="waiting-rate" label="Waiting charge" value={value.waiting_rate_per_min} onChange={(n) => set("waiting_rate_per_min", n)} suffix={`${sym}/min`} />
        <View style={{ flex: 1 }} />
      </Row>
      {value.mode !== "own_car" ? (
        <Notice color={C.amber}>
          <Check testID="fare-is-estimate-checkbox" label="Cab not booked yet — this fare is an estimate" value={value.fare_is_estimate} onChange={(v) => (lockMode && value.fare_is_estimate ? undefined : set("fare_is_estimate", v))} />
        </Notice>
      ) : null}
      <T v="h3">Split trip fare & tolls</T>
      <Row>
        <Chip testID="fare-split-distance" label="By distance travelled" color={C.emerald} active={value.split_method === "distance"} onPress={() => set("split_method", "distance")} />
        <Chip testID="fare-split-equal" label="Equally" color={C.emerald} active={value.split_method === "equal"} onPress={() => set("split_method", "equal")} />
      </Row>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="h3">{`Travellers (${value.passengers.length})`}</T>
        <Chip testID="fare-add-passenger" label="+ Add" active={false} disabled={value.passengers.length >= 7} onPress={() => set("passengers", [...value.passengers, { name: `Traveller ${value.passengers.length + 1}`, distance_km: value.trip_distance_km, pays_detour: false, pays_waiting: false }])} />
      </Row>
      {value.passengers.map((p, i) => (
        <View key={`${formKey}-${i}-${value.passengers.length}`} style={[styles.option, { borderColor: C.border, backgroundColor: C.input, gap: 10 }]}>
          <Row>
            <Field testID={`fare-passenger-${i}-name`} defaultValue={p.name} onChangeText={(t) => setP(i, { name: t })} style={{ flex: 1 }} accessibilityLabel="Traveller name" />
            <Field testID={`fare-passenger-${i}-distance`} defaultValue={String(p.distance_km)} keyboardType="decimal-pad" mono suffix="km" onChangeText={(t) => setP(i, { distance_km: num(t) })} style={{ width: 110 }} accessibilityLabel="Distance travelled" />
            <Pressable testID={`fare-passenger-${i}-remove`} disabled={value.passengers.length <= 2} onPress={() => set("passengers", value.passengers.filter((_, j) => j !== i))} accessibilityLabel="Remove traveller" hitSlop={8} style={{ opacity: value.passengers.length <= 2 ? 0.3 : 1 }}>
              <Feather name="trash-2" size={18} color={C.roseText} />
            </Pressable>
          </Row>
          <Row gap={16} style={{ flexWrap: "wrap" }}>
            <Check testID={`fare-passenger-${i}-pays-detour`} label="Caused the detour" value={p.pays_detour} onChange={(v) => setP(i, { pays_detour: v })} />
            <Check testID={`fare-passenger-${i}-pays-waiting`} label="Vehicle waited for them" value={p.pays_waiting} onChange={(v) => setP(i, { pays_waiting: v })} />
          </Row>
        </View>
      ))}
    </View>
  );
}

export function FareLiveResult({ input }: { input: FareInput }) {
  const q = useFareResult(input);
  if (q.isError) return <Notice color={C.rose} testID="fare-result-error">{errorMessage(q.error, "Fare calculator unavailable — check the values")}</Notice>;
  if (!q.data) return <Loading />;
  return (
    <View style={{ opacity: q.stale ? 0.5 : 1 }}>
      <FareResultView result={q.data} />
    </View>
  );
}

export const fareFont = F.mono;
