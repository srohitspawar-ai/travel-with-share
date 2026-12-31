import { useState } from "react";
import { ChevronDown } from "lucide-react";
import ChoiceField from "@/components/ChoiceField";
import RadiusSelector from "@/components/RadiusSelector";
import { formatDistanceM } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RidePreferences } from "@/lib/types";

const DETOURS = [0.5, 1, 2, 3, 5, 10];
const WINDOWS = [15, 30, 60, 120, 240, 480];
const windowLabel = (v: number) => (v < 60 || v % 30 ? `±${v} min` : `±${v / 60} h`);

export const PRESETS = [
  { name: "Nearby", values: { pickup_radius_m: 500, dest_radius_m: 1000, max_detour_km: 1, time_window_min: 30 } },
  { name: "Balanced", values: { pickup_radius_m: 2000, dest_radius_m: 2000, max_detour_km: 3, time_window_min: 60 } },
  { name: "Flexible", values: { pickup_radius_m: 5000, dest_radius_m: 5000, max_detour_km: 10, time_window_min: 120 } },
] as const;

export const DEFAULT_MATCH_SETTINGS = PRESETS[1].values;

/** Three one-tap presets, with every value editable under Advanced. */
export default function MatchSettings({ id, value, onChange }: { id: string; value: RidePreferences; onChange: (v: RidePreferences) => void }) {
  // Remounts the fields after a preset tap so their dropdowns drop any custom entry.
  const [version, setVersion] = useState(0);
  const selected = PRESETS.find((p) => Object.entries(p.values).every(([k, v]) => value[k as keyof typeof p.values] === v));

  return (
    <div className="space-y-3" data-testid={`${id}-settings`}>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            aria-pressed={selected === p}
            data-testid={`${id}-preset-${p.name.toLowerCase()}`}
            onClick={() => {
              onChange({ ...value, ...p.values });
              setVersion((n) => n + 1);
            }}
            className={cn("min-h-11 rounded-xl border text-sm font-semibold transition-colors", selected === p ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400 hover:text-slate-200")}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400" data-testid={`${id}-summary`}>
        {!selected && "Custom · "}Pickup {formatDistanceM(value.pickup_radius_m)} · Destination {formatDistanceM(value.dest_radius_m)} · Detour {value.max_detour_km} km · Time {windowLabel(value.time_window_min)}
      </p>
      <details className="group" data-testid={`${id}-advanced`}>
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm text-slate-300 [&::-webkit-details-marker]:hidden">
          Advanced
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div key={version} className="mt-2 grid items-start gap-4 sm:grid-cols-2">
          <RadiusSelector id={`${id}-destination`} label="Destination search radius" value={value.dest_radius_m} onChange={(m) => onChange({ ...value, dest_radius_m: m })} />
          <RadiusSelector id={`${id}-pickup`} label="Pickup search radius" value={value.pickup_radius_m} onChange={(m) => onChange({ ...value, pickup_radius_m: m })} />
          <ChoiceField id={`${id}-detour`} label="Maximum extra detour" value={value.max_detour_km} options={DETOURS} format={(v) => `${v} km`} onChange={(km) => onChange({ ...value, max_detour_km: km })} unit="km" min={0} max={50} />
          <ChoiceField id={`${id}-window`} label="Departure flexibility" value={value.time_window_min} options={WINDOWS} format={windowLabel} onChange={(v) => onChange({ ...value, time_window_min: Math.round(v) })} unit="minutes" min={10} max={720} />
        </div>
      </details>
    </div>
  );
}
