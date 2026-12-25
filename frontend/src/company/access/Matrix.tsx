import { Check, Minus } from "lucide-react";
import type { Catalog } from "@/company/api";
import { cn } from "@/lib/utils";

export const word = (a: string) => a[0].toUpperCase() + a.slice(1);

/** Turning something on also turns on "view" for it; turning "view" off turns the whole module off. */
export function flip(now: Set<string>, module: string, action: string, on: boolean) {
  const next = new Set(now);
  if (on) { next.add(`${module}:${action}`); next.add(`${module}:view`); }
  else if (action === "view") [...next].filter((p) => p.startsWith(`${module}:`)).forEach((p) => next.delete(p));
  else next.delete(`${module}:${action}`);
  return next;
}

/** Modules down, actions as switches. The same table edits a role and shows a preview (without `onChange`). */
export default function Matrix({ catalog, value, onChange }: { catalog: Catalog; value: Set<string>; onChange?: (v: Set<string>) => void }) {
  return (
    <div data-testid="matrix">
      <ul className="divide-y divide-border">
        {catalog.modules.map((m) => {
          const all = Object.keys(m.actions).map((a) => `${m.id}:${a}`);
          const on = all.filter((p) => value.has(p)).length;
          const setAll = () => { const next = new Set(value); all.forEach((p) => (on === all.length ? next.delete(p) : next.add(p))); onChange?.(next); };
          return (
            <li key={m.id} className="grid gap-2 px-5 py-3 sm:grid-cols-[11rem_1fr_auto] sm:items-center">
              <b>{m.name}</b>
              <div className="flex flex-wrap gap-2">
                {catalog.actions.filter((a) => m.actions[a]).map((a) => {
                  const p = `${m.id}:${a}`, has = value.has(p);
                  const look = cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold sm:min-h-9", has ? "border-primary bg-accent text-accent-foreground" : "border-border text-muted-foreground");
                  const face = <>{has ? <Check className="size-4" /> : <Minus className="size-4 opacity-50" />}{word(a)}</>;
                  return onChange
                    ? <button key={a} type="button" role="switch" aria-checked={has} aria-label={`${m.name}: ${m.actions[a]}`} title={m.actions[a]} data-testid={`perm-${p}`} onClick={() => onChange(flip(value, m.id, a, !has))} className={cn(look, "transition-colors hover:border-primary")}>{face}</button>
                    : <span key={a} title={m.actions[a]} data-testid={`shown-${p}`} data-on={has} className={look}>{face}<span className="sr-only">{has ? "allowed" : "not allowed"}</span></span>;
                })}
              </div>
              {onChange && all.length > 1 && <button type="button" data-testid={`all-${m.id}`} onClick={setAll} className="min-h-10 justify-self-start rounded-lg px-2 text-sm font-semibold text-primary hover:underline sm:justify-self-end">{on === all.length ? "Clear all" : "Select all"}</button>}
            </li>
          );
        })}
      </ul>
      {onChange && <p className="border-t border-border bg-muted px-5 py-3 text-sm text-muted-foreground"><b>Not built yet:</b> {catalog.later.join(", ")}. They will show here when they work.</p>}
    </div>
  );
}
