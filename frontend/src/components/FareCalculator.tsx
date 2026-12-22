import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { currencySymbol, errorMessage, formatMoney, MODE_LABELS } from "@/lib/format";
import { useDebounced } from "@/lib/useDebounced";
import type { FareInput, FareResult, RideMode } from "@/lib/types";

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

function NumField({
  id,
  label,
  value,
  onChange,
  suffix,
  step = 1,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (n: number) => void;
  suffix?: string;
  step?: number;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-slate-400">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          data-testid={`fare-input-${id}`}
          type="number"
          inputMode="decimal"
          min={0}
          step={step}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))}
          className="h-10 border-slate-700 bg-slate-900 pr-14 font-mono"
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500">{suffix}</span>}
      </div>
    </div>
  );
}

export function useFareResult(input: FareInput) {
  const debounced = useDebounced(input, 350);
  const q = useQuery({
    queryKey: ["fare-calc", debounced],
    queryFn: () => apiPost<FareResult>("/fare/calculate", debounced),
    placeholderData: keepPreviousData,
    retry: false,
  });
  // True while the visible result does not yet reflect the current inputs.
  const stale = q.isPlaceholderData || q.isFetching || JSON.stringify(debounced) !== JSON.stringify(input);
  return { ...q, stale };
}

export function FareResultView({ result, testId = "fare-result" }: { result: FareResult; testId?: string }) {
  const c = result.currency;
  return (
    <div data-testid={testId} className="space-y-3">
      <div className="flex items-end justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <div>
          <p className="text-xs tracking-wide text-emerald-300 uppercase">Total trip cost</p>
          <p data-testid={`${testId}-total`} className="font-heading text-3xl font-bold text-white">
            {formatMoney(result.total, c)}
          </p>
        </div>
        <p className="text-right text-xs text-slate-400">
          Equal split
          <br />
          <span className="font-mono text-sm text-slate-200">{formatMoney(result.per_person_equal, c)}</span> / person
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {(
          [
            [result.base_source, result.base_cost],
            ["Tolls & parking", result.tolls],
            ["Extra route distance", result.detour_cost],
            ["Waiting charges", result.waiting_cost],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
            <dt className="truncate text-xs text-slate-400" title={k}>{k}</dt>
            <dd className="font-mono text-slate-100">{formatMoney(v, c)}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-hidden rounded-xl border border-slate-800">
        {result.shares.map((s, i) => (
          <div key={i} data-testid={`${testId}-share-${i}`} className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/60 px-3 py-2.5 last:border-b-0">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-100">{s.name}</p>
              <p className="text-[11px] text-slate-400">
                trip {formatMoney(s.trip_share, c)} · tolls {formatMoney(s.toll_share, c)}
                {s.detour_charge > 0 && ` · detour ${formatMoney(s.detour_charge, c)}`}
                {s.waiting_charge > 0 && ` · waiting ${formatMoney(s.waiting_charge, c)}`}
              </p>
            </div>
            <p data-testid={`${testId}-share-${i}-total`} className="font-heading text-lg font-bold text-sky-300">
              {formatMoney(s.total, c)}
            </p>
          </div>
        ))}
      </div>
      <ul className="space-y-1 text-xs text-slate-400">
        {result.notes.map((n) => (
          <li key={n}>• {n}</li>
        ))}
      </ul>
    </div>
  );
}

/** Controlled fare form. `lockMode` keeps the ride type fixed when editing an agreed ride. */
export default function FareCalculatorForm({
  value,
  onChange,
  lockMode = false,
}: {
  value: FareInput;
  onChange: (v: FareInput) => void;
  lockMode?: boolean;
}) {
  const sym = currencySymbol(value.currency);
  const set = <K extends keyof FareInput>(k: K, v: FareInput[K]) => onChange({ ...value, [k]: v });
  const setP = (i: number, patch: Partial<FareInput["passengers"][number]>) =>
    set("passengers", value.passengers.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <div className="space-y-5" data-testid="fare-form">
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-200">Ride type</p>
        <div className="grid grid-cols-2 gap-2">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              disabled={lockMode && value.mode !== m}
              data-testid={`fare-mode-${m}`}
              onClick={() =>
                onChange({
                  ...value,
                  mode: m,
                  booked_fare: m === "own_car" ? null : value.booked_fare ?? 500,
                  fuel_cost_per_km: m === "own_car" ? value.fuel_cost_per_km ?? 8 : null,
                })
              }
              className={cn(
                "min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors disabled:opacity-40",
                value.mode === m ? "border-sky-500 bg-sky-500/15 text-sky-200" : "border-slate-700 text-slate-300 hover:border-slate-500",
              )}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <NumField id="trip-distance" label="Trip distance" value={value.trip_distance_km} onChange={(n) => set("trip_distance_km", n)} suffix="km" step={0.1} />
        {value.mode === "own_car" ? (
          <NumField id="fuel-cost" label="Fuel cost" value={value.fuel_cost_per_km} onChange={(n) => set("fuel_cost_per_km", n)} suffix={`${sym}/km`} step={0.5} />
        ) : (
          <NumField id="booked-fare" label={`${value.fare_is_estimate ? "Estimated" : "Booked"} ${MODE_LABELS[value.mode]} fare`} value={value.booked_fare} onChange={(n) => set("booked_fare", n)} suffix={sym} />
        )}
        <NumField id="tolls" label="Tolls & parking" value={value.tolls} onChange={(n) => set("tolls", n)} suffix={sym} />
        <div />
        <NumField id="extra-distance" label="Extra route distance" value={value.extra_distance_km} onChange={(n) => set("extra_distance_km", n)} suffix="km" step={0.1} />
        <NumField id="extra-rate" label="Extra distance rate" value={value.extra_rate_per_km} onChange={(n) => set("extra_rate_per_km", n)} suffix={`${sym}/km`} step={0.5} />
        <NumField id="waiting-minutes" label="Waiting time" value={value.waiting_minutes} onChange={(n) => set("waiting_minutes", n)} suffix="min" />
        <NumField id="waiting-rate" label="Waiting charge" value={value.waiting_rate_per_min} onChange={(n) => set("waiting_rate_per_min", n)} suffix={`${sym}/min`} step={0.5} />
      </div>

      {value.mode !== "own_car" && (
        <label className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
          <Checkbox data-testid="fare-is-estimate-checkbox" checked={value.fare_is_estimate} disabled={lockMode && value.fare_is_estimate} onCheckedChange={(c) => set("fare_is_estimate", !!c)} />
          Cab not booked yet — this fare is an estimate
        </label>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-200">Split trip fare & tolls</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["distance", "By distance travelled"],
              ["equal", "Equally"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              data-testid={`fare-split-${k}`}
              onClick={() => set("split_method", k)}
              className={cn(
                "min-h-10 rounded-xl border text-sm transition-colors",
                value.split_method === k ? "border-emerald-500 bg-emerald-500/15 text-emerald-200" : "border-slate-700 text-slate-300",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-slate-200">Travellers ({value.passengers.length})</p>
          <button
            type="button"
            data-testid="fare-add-passenger"
            disabled={value.passengers.length >= 7}
            onClick={() => set("passengers", [...value.passengers, { name: `Traveller ${value.passengers.length + 1}`, distance_km: value.trip_distance_km, pays_detour: false, pays_waiting: false }])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 disabled:opacity-40"
          >
            <Plus className="size-3.5" /> Add
          </button>
        </div>
        {value.passengers.map((p, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="flex gap-2">
              <Input
                data-testid={`fare-passenger-${i}-name`}
                value={p.name}
                onChange={(e) => setP(i, { name: e.target.value })}
                className="h-9 flex-1 border-slate-700 bg-slate-950"
                aria-label="Traveller name"
              />
              <div className="relative w-28">
                <Input
                  data-testid={`fare-passenger-${i}-distance`}
                  type="number"
                  min={0}
                  step={0.1}
                  value={p.distance_km}
                  onChange={(e) => setP(i, { distance_km: Math.max(0, Number(e.target.value)) })}
                  className="h-9 border-slate-700 bg-slate-950 pr-9 font-mono"
                  aria-label="Distance travelled"
                />
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-slate-500">km</span>
              </div>
              <button
                type="button"
                data-testid={`fare-passenger-${i}-remove`}
                disabled={value.passengers.length <= 2}
                onClick={() => set("passengers", value.passengers.filter((_, j) => j !== i))}
                aria-label="Remove traveller"
                className="rounded-lg px-2 text-slate-500 hover:text-rose-400 disabled:opacity-30"
              >
                {value.passengers.length <= 2 ? <Minus className="size-4" /> : <Trash2 className="size-4" />}
              </button>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2">
                <Checkbox data-testid={`fare-passenger-${i}-pays-detour`} checked={p.pays_detour} onCheckedChange={(c) => setP(i, { pays_detour: !!c })} />
                Caused the detour
              </label>
              <label className="flex items-center gap-2">
                <Checkbox data-testid={`fare-passenger-${i}-pays-waiting`} checked={p.pays_waiting} onCheckedChange={(c) => setP(i, { pays_waiting: !!c })} />
                Vehicle waited for them
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FareLiveResult({ input }: { input: FareInput }) {
  const q = useFareResult(input);
  if (q.isError) return <p data-testid="fare-result-error" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">{errorMessage(q.error, "Fare calculator unavailable — check the values")}</p>;
  if (!q.data) return <div className="h-40 animate-pulse rounded-xl bg-slate-900" />;
  return (
    <div className={cn("transition-opacity", q.stale && "opacity-50")}>
      <FareResultView result={q.data} />
    </div>
  );
}
