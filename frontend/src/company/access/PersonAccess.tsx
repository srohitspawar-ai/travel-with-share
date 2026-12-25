import { flip } from "@/company/access/Matrix";
import { useCatalog, useRoles } from "@/company/api";
import { Badge, Failed, Loading } from "@/company/ui";
import { cn } from "@/lib/utils";

/** How many switches are not the same as the role. */
export const changes = (usual: Set<string>, now: Set<string>) => [...usual].filter((p) => !now.has(p)).length + [...now].filter((p) => !usual.has(p)).length;

/** Only for the CEO: the role fills the switches, and any of them can be changed for this one person. `null` means as the role. */
export default function PersonAccess({ role, value, onChange }: { role: string; value: Set<string> | null; onChange: (v: Set<string> | null) => void }) {
  const roles = useRoles(), catalog = useCatalog();
  const given = roles.data?.find((r) => r.id === role);
  if (roles.isError || catalog.isError) return <Failed text="Could not load the access list. The person will get what the role gives." again={() => { void roles.refetch(); void catalog.refetch(); }} />;
  if (!given || !catalog.data) return <Loading />;
  const usual = new Set(given.permissions), now = value ?? usual, n = changes(usual, now);
  const press = (module: string, action: string, on: boolean) => {
    const next = flip(now, module, action, on);
    onChange(changes(usual, next) ? next : null);
  };
  return (
    <section data-testid="person-access" className="border-t border-border pt-4">
      <h3 className="font-heading text-base font-bold">What this person can do</h3>
      <p className="text-sm text-muted-foreground">The role sets these. Change any of them for this person only.</p>
      {catalog.data.modules.map((m) => (
        <fieldset key={m.id} className="mt-4">
          <legend className="font-semibold">{m.name}</legend>
          <ul className="divide-y divide-border">{catalog.data.actions.filter((a) => m.actions[a]).map((a) => {
            const p = `${m.id}:${a}`, on = now.has(p);
            return (
              <li key={a}><button type="button" role="switch" aria-checked={on} aria-label={`${m.name}: ${m.actions[a]}`} data-testid={`person-${p}`} onClick={() => press(m.id, a, !on)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm">
                <span className="min-w-0 flex-1">{m.actions[a]}</span>
                {on !== usual.has(p) && <Badge tone={on ? "good" : "bad"}>{on ? "Added" : "Blocked"}</Badge>}
                <span aria-hidden className={cn("relative h-6 w-10.5 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-muted-foreground/40")}><span className={cn("absolute top-0.75 left-0.75 size-4.5 rounded-full bg-white transition-transform", on && "translate-x-4.5")} /></span>
              </button></li>
            );
          })}</ul>
        </fieldset>
      ))}
      <div data-testid="person-changes" aria-live="polite" className="mt-4 flex items-center gap-3 rounded-lg bg-accent px-3 py-2.5 text-sm text-accent-foreground">
        <p className="min-w-0 flex-1">{n ? <><b>{n} {n === 1 ? "change" : "changes"} from the usual role.</b> They start when this person joins.</> : "Exactly what the role gives."}</p>
        {n > 0 && <button type="button" data-testid="person-reset" onClick={() => onChange(null)} className="min-h-9 shrink-0 font-semibold hover:underline">Reset</button>}
      </div>
    </section>
  );
}
