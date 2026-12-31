import { Fragment, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, GripVertical, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { AdminPage } from "@/company/Shell";
import { useMe, useRoles, useSave, type Person } from "@/company/api";
import { Badge, Card, Confirm, Failed, FIELD, Field, Loading, Modal } from "@/company/ui";
import { StepsPlan } from "@/company/work/parts";
import { useColleagues, useWorkflows, type Approver, type Preview, type Step, type Who, type Workflow } from "@/company/work";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

const WHO: Record<Who, string> = { manager: "Their manager", department_head: "Department head", hr: "HR", ceo: "CEO", person: "A chosen person", role: "Everyone with a role" };
const LATE = { manager: "Also ask the next manager", ceo: "Also ask the CEO", wait: "Only send a reminder" };
const REJECT = { stop: "Stop and tell the employee", back: "Send back so they can change it" };
const FACT = { days: "Is it for this many days or more?", amount: "Is the amount this much in ₹ or more?" };
const DONE: Record<Workflow["kind"], string> = { leave: "Approved, leave days are updated", correction: "Approved, the day is corrected", other: "Approved, the employee is told" };

const asks = (who: Who): Approver => ({ who, id: null });
const fresh = (...who: Who[]): Step => ({ approvers: who.map(asks), need: "all", days: 2, late: "manager", reject: "stop", when: null });

/** Takes one step out and puts it before the gap `to` (gaps are counted before it was taken out). */
export function move(steps: Step[], from: number, to: number): Step[] {
  const next = [...steps], [one] = next.splice(from, 1);
  next.splice(to > from ? to - 1 : to, 0, one);
  return next;
}
export const insert = (steps: Step[], at: number, step: Step): Step[] => [...steps.slice(0, at), step, ...steps.slice(at)];
/** Something the person still has to fill in, or null. */
export const missing = (steps: Step[]): string | null => (!steps.length ? "Add at least one step" : steps.some((s) => s.approvers.some((a) => (a.who === "person" || a.who === "role") && !a.id)) ? "Choose the person or role in every step" : steps.some((s) => s.when && !(s.when.least > 0)) ? "Fill in the number in every condition" : null);

function StepForm({ step, facts, people, onChange, onRemove }: { step: Step; facts: Workflow["facts"]; people: Person[]; onChange: (s: Step) => void; onRemove: () => void }) {
  const ceo = useAdminMe().data?.role === "owner";
  const roles = useRoles(ceo).data ?? [];
  const set = (i: number, a: Approver) => onChange({ ...step, approvers: step.approvers.map((x, n) => (n === i ? a : x)) });
  return (
    <div data-testid="step-form" className="space-y-4">
      <div className="space-y-2"><p className="text-sm font-semibold">Who answers</p>
        {step.approvers.map((a, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-border p-2">
            <div className="flex gap-2"><select aria-label="Who answers" data-testid="step-who" value={a.who} onChange={(e) => set(i, asks(e.target.value as Who))} className={FIELD}>{(Object.keys(WHO) as Who[]).filter((w) => w !== "role" || ceo || a.who === "role").map((w) => <option key={w} value={w}>{WHO[w]}</option>)}</select>
              {step.approvers.length > 1 && <button type="button" aria-label="Remove this person" onClick={() => onChange({ ...step, approvers: step.approvers.filter((_, n) => n !== i) })} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><Trash2 className="size-4" /></button>}</div>
            {(a.who === "person" || a.who === "role") && <select aria-label={a.who === "person" ? "Person" : "Role"} data-testid="step-id" value={a.id ?? ""} onChange={(e) => set(i, { ...a, id: e.target.value || null })} className={FIELD}><option value="">Choose</option>{(a.who === "person" ? people.map((p) => [p.user_id, p.name]) : roles.map((r) => [r.id, r.name])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
          </div>
        ))}
        {step.approvers.length < 5 && <button type="button" data-testid="step-together" onClick={() => onChange({ ...step, approvers: [...step.approvers, asks("hr")] })} className="min-h-10 text-sm font-semibold text-primary hover:underline">Add another person to this step</button>}
      </div>
      {step.approvers.length > 1 && <Field label="How many must say yes"><select data-testid="step-need" value={step.need} onChange={(e) => onChange({ ...step, need: e.target.value as Step["need"] })} className={FIELD}><option value="all">Everyone</option><option value="any">One is enough</option></select></Field>}
      {facts.length > 0 && (
        <div className="space-y-2"><label className="flex min-h-10 items-center gap-3 font-semibold"><input type="checkbox" data-testid="step-when" checked={!!step.when} onChange={(e) => onChange({ ...step, when: e.target.checked ? { fact: facts[0], least: facts[0] === "days" ? 3 : 5000 } : null })} className="size-5 accent-(--primary)" /> Only sometimes</label>
          {step.when && <Field label={FACT[step.when.fact]}><input type="number" data-testid="step-least" min={0.5} step={step.when.fact === "days" ? 0.5 : 1} value={step.when.least || ""} onChange={(e) => onChange({ ...step, when: { ...step.when!, least: Number(e.target.value) } })} className={FIELD} /></Field>}</div>
      )}
      <Field label="Days to answer"><input type="number" data-testid="step-days" min={1} max={30} value={step.days} onChange={(e) => onChange({ ...step, days: Math.min(30, Math.max(1, Number(e.target.value))) })} className={FIELD} /></Field>
      <Field label="If they are late"><select value={step.late} onChange={(e) => onChange({ ...step, late: e.target.value as Step["late"] })} className={FIELD}>{Object.entries(LATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="If they reject"><select value={step.reject} onChange={(e) => onChange({ ...step, reject: e.target.value as Step["reject"] })} className={FIELD}>{Object.entries(REJECT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Button type="button" variant="outline" data-testid="step-remove" onClick={onRemove} className="h-10 w-full text-(--bad)">Remove step</Button>
    </div>
  );
}

function TryIt({ w, steps, people, open, onClose }: { w: Workflow; steps: Step[]; people: Person[]; open: boolean; onClose: () => void }) {
  const [who, setWho] = useState("");
  const [n, setN] = useState("1");
  const fact = w.facts[0];
  const q = useQuery({ queryKey: ["admin", "work", "try", w.kind, who, n, steps], queryFn: () => apiPost<Preview>(`/company/approval-steps/${w.kind}/try`, { steps, user_id: who, facts: fact ? { [fact]: Number(n) || 0 } : {} } as never), enabled: open && !!who, retry: false });
  return (
    <Modal open={open} onClose={onClose} title="Try it" text="See who would be asked. Nothing is sent." footer={<Button onClick={onClose} className="h-10 px-4">Close</Button>}>
      <div className="space-y-4">
        <Field label="Who is asking"><select data-testid="try-who" value={who} onChange={(e) => setWho(e.target.value)} className={FIELD}><option value="">Choose a person</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select></Field>
        {fact && <Field label={fact === "days" ? "For how many days" : "Amount in ₹"}><input type="number" min={0} data-testid="try-n" value={n} onChange={(e) => setN(e.target.value)} className={FIELD} /></Field>}
        {q.isError && <p role="alert" className="text-(--bad)">{errorMessage(q.error)}</p>}{q.data && <StepsPlan steps={q.data.steps} />}
      </div>
    </Modal>
  );
}

function Builder({ w, people }: { w: Workflow; people: Person[] }) {
  const [steps, setSteps] = useState(w.steps);
  const [at, setAt] = useState(0);
  const [over, setOver] = useState<number | null>(null);
  const [open, setOpen] = useState<"try" | "save" | "reset" | null>(null);
  const roles = useRoles(useAdminMe().data?.role === "owner").data ?? [];
  const changed = JSON.stringify(steps) !== JSON.stringify(w.steps);
  const problem = missing(steps);
  const close = () => setOpen(null);
  const save = useSave(() => apiPut(`/company/approval-steps/${w.kind}`, { steps } as never), "Saved. New requests use these steps.", close);
  const reset = useSave(() => apiDelete(`/company/approval-steps/${w.kind}`), "The usual steps are back", close);
  const palette: [string, () => Step][] = [["Their manager", () => fresh("manager")], ["Department head", () => fresh("department_head")], ["HR", () => fresh("hr")], ["CEO", () => fresh("ceo")], ["A chosen person", () => fresh("person")], ["Two people together", () => fresh("manager", "hr")],
    ...(w.facts.length ? [["Only sometimes", () => ({ ...fresh("hr"), when: { fact: w.facts[0], least: w.facts[0] === "days" ? 3 : 5000 } })] as [string, () => Step]] : [])];
  const put = (next: Step[], select: number) => { setSteps(next); setAt(Math.max(0, Math.min(select, next.length - 1))); };
  const drop = (e: React.DragEvent, gap: number) => {
    e.preventDefault(); setOver(null);
    const [what, n] = e.dataTransfer.getData("text/plain").split(":");
    if (what === "new" && palette[Number(n)] && steps.length < 10) put(insert(steps, gap, palette[Number(n)][1]()), gap);
    if (what === "step" && steps[Number(n)]) put(move(steps, Number(n), gap), gap > Number(n) ? gap - 1 : gap);
  };
  const nameOf = (a: Approver) => (a.who === "person" ? people.find((p) => p.user_id === a.id)?.name : a.who === "role" ? roles.find((r) => r.id === a.id)?.name : null) ?? WHO[a.who];
  const gap = (i: number) => <div data-testid={`gap-${i}`} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, i)} className="mx-auto flex h-8 w-full max-w-md items-center justify-center"><span className={cn("transition-all", over === i ? "h-2 w-full rounded bg-primary" : "h-full w-0.5 bg-input")} /></div>;
  const tool = "flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-30";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p data-testid="steps-state" className="mr-auto text-sm text-muted-foreground">{problem ?? (changed ? "Not saved yet" : w.changed ? `Changed by ${w.changed_by}` : "The usual steps")}</p>
        {w.changed && <Button variant="outline" data-testid="steps-reset" onClick={() => setOpen("reset")} className="h-10 px-4"><RotateCcw className="size-4" /> Usual steps</Button>}
        <Button variant="outline" data-testid="steps-try" disabled={!!problem} onClick={() => setOpen("try")} className="h-10 px-4"><Play className="size-4" /> Try it</Button>
        <Button data-testid="steps-save" disabled={!changed || !!problem} onClick={() => setOpen("save")} className="h-10 px-5">Save and use</Button>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[13rem_1fr_18rem]">
        <Card className="p-4"><h2 className="font-heading font-bold">Add a step</h2><p className="mb-3 text-sm text-muted-foreground">Tap it, or drag it into the list</p>
          <ul className="flex flex-wrap gap-2 xl:block xl:space-y-2">{palette.map(([name, make], i) => <li key={name}><button type="button" draggable data-testid={`add-${i}`} disabled={steps.length >= 10} onDragStart={(e) => e.dataTransfer.setData("text/plain", `new:${i}`)} onClick={() => put([...steps, make()], steps.length)} className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-border px-3 text-left text-sm font-semibold hover:border-primary disabled:opacity-50"><Plus className="size-4 shrink-0 text-primary" />{name}</button></li>)}</ul></Card>
        <Card className="bg-muted p-4 text-center">
          <Badge tone="blue">Employee sends: {w.name.toLowerCase()}</Badge>
          {gap(0)}
          {steps.map((s, i) => (
            <Fragment key={i}>
              {s.when && <><div className="mx-auto max-w-md rounded-xl border border-(--warn)/40 bg-(--warn)/12 px-4 py-3 font-semibold">{s.when.fact === "days" ? `Is it ${s.when.least} days or more?` : `Is it ₹${s.when.least.toLocaleString("en-IN")} or more?`}<span className="block text-sm font-normal text-muted-foreground">Yes: ask below. No: skip step {i + 1}.</span></div><span className="mx-auto block h-4 w-0.5 bg-input" /></>}
              <div draggable data-testid="step" onDragStart={(e) => e.dataTransfer.setData("text/plain", `step:${i}`)} className={cn("mx-auto flex max-w-md items-center gap-2 rounded-xl border-2 bg-card p-3 text-left", i === at ? "border-primary" : "border-border")}>
                <GripVertical aria-hidden className="hidden size-5 shrink-0 cursor-grab text-muted-foreground xl:block" />
                <button type="button" data-testid={`step-${i}`} aria-pressed={i === at} onClick={() => setAt(i)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-foreground">{i + 1}</span><span className="min-w-0"><b className="block break-words">{s.approvers.map(nameOf).join(s.need === "all" ? " and " : " or ")}</b><span className="block text-sm text-muted-foreground">{s.days} {s.days === 1 ? "day" : "days"} to answer</span></span></button>
                <span className="flex shrink-0 flex-col sm:flex-row"><button type="button" aria-label={`Move step ${i + 1} up`} disabled={!i} onClick={() => put(move(steps, i, i - 1), i - 1)} className={tool}><ArrowUp className="size-4" /></button><button type="button" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => put(move(steps, i, i + 2), i + 1)} className={tool}><ArrowDown className="size-4" /></button></span>
              </div>
              {gap(i + 1)}
            </Fragment>
          ))}
          <Badge tone="good">{DONE[w.kind]}</Badge>
          {steps.length > 0 && steps.every((s) => s.when) && <p className="mt-3 text-sm text-(--warn)">If no step fits, the request is approved by itself.</p>}
        </Card>
        {steps[at] && <Card className="p-4"><h2 className="mb-3 font-heading font-bold">Step {at + 1}</h2><StepForm key={at} step={steps[at]} facts={w.facts} people={people} onChange={(s) => setSteps(steps.map((x, n) => (n === at ? s : x)))} onRemove={() => put(steps.filter((_, n) => n !== at), at - 1)} /></Card>}
      </div>
      <p className="text-sm text-muted-foreground">Nobody can answer their own request. The CEO can always answer. Requests already sent keep their old steps.</p>
      <TryIt w={w} steps={steps} people={people} open={open === "try"} onClose={close} />
      <Confirm open={open === "save"} title="Use these steps?" text="New requests follow them from now on." yes="Yes, use them" busy={save.isPending} onYes={() => save.mutate()} onClose={close} />
      <Confirm open={open === "reset"} title="Go back to the usual steps?" yes="Yes, go back" danger busy={reset.isPending} onYes={() => reset.mutate()} onClose={close} />
    </>
  );
}

export default function ApprovalSteps() {
  const { kind = "leave" } = useParams();
  const navigate = useNavigate();
  const may = !!useAdminMe().data?.permissions.includes("approvals:manage");
  const q = useWorkflows(), me = useMe().data, others = useColleagues(may).data;
  const w = q.data?.find((x) => x.kind === kind) ?? q.data?.[0];
  return (
    <AdminPage title="Approval steps" text="Who has to say yes, and in which order" needs="approvals:manage" testId="steps-page" crumbs={[{ to: "/admin/approvals", label: "Approvals" }]}>
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load the steps.")} again={() => void q.refetch()} /> : !w || !others || !me ? <Loading /> : (
        <>
          <div className="max-w-xs"><Field label="Steps for"><select data-testid="steps-kind" value={w.kind} onChange={(e) => navigate(`/admin/approvals/steps/${e.target.value}`)} className={FIELD}>{q.data!.map((x) => <option key={x.kind} value={x.kind}>{x.name}</option>)}</select></Field></div>
          <Builder key={w.kind + JSON.stringify(w.steps)} w={w} people={[{ user_id: me.user_id, name: me.name }, ...others]} />
        </>
      )}
    </AdminPage>
  );
}
