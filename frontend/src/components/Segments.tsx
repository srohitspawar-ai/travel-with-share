import { cn } from "@/lib/utils";

/** Two or three choices side by side. */
export default function Segments<V extends string>({ id, label, options, value, onChange }: { id: string; label: string; options: readonly (readonly [V, string])[]; value: V; onChange: (v: V) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" data-testid={`${id}-${v}`} aria-pressed={v === value} onClick={() => onChange(v)} className={cn("min-h-11 flex-1 rounded-lg px-1.5 text-sm leading-tight font-semibold transition-colors", v === value ? "bg-sky-600 text-white" : "text-slate-300 hover:text-white")}>
          {text}
        </button>
      ))}
    </div>
  );
}
