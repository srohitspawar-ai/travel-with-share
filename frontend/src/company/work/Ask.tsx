import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useSave } from "@/company/api";
import { FIELD, Field, Modal } from "@/company/ui";
import { StepsPlan } from "@/company/work/parts";
import { days, todayIndia, useLeave, type KindId, type Preview, type RequestDetail } from "@/company/work";
import { Button } from "@/components/ui/button";
import { apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

type Data = Record<string, string | number | boolean | null>;
const TITLE: Record<KindId, string> = { leave: "Ask for leave", correction: "Correct attendance", other: "New request" };
const NEEDED: Record<KindId, string[]> = { leave: ["type", "start", "end", "reason"], correction: ["day", "first", "last", "reason"], other: ["title"] };

function usualData(kind: KindId, day?: string): Data {
  if (kind === "leave") return { type: "", start: "", end: "", half: false, reason: "" };
  if (kind === "correction") return { day: day ?? todayIndia(), first: "", last: "", reason: "" };
  return { title: "", amount: "", reason: "" };
}

function Form({ kind, day, again, onClose }: { kind: KindId; day?: string; again?: RequestDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const [d, setD] = useState<Data>(() => again?.data ?? usualData(kind, day));
  const set = (more: Data) => setD((x) => ({ ...x, ...more }));
  const year = String(d.start || todayIndia()).slice(0, 4);
  const types = useLeave(/^20\d\d$/.test(year) ? year : undefined).data;
  const body = { ...d, ...(kind === "leave" && { type: d.type || types?.[0]?.id || "" }), ...(kind === "other" && { amount: d.amount ? Number(d.amount) : null }) } as Data;
  const full = NEEDED[kind].every((k) => String(body[k] ?? "").trim().length >= (k === "reason" || k === "title" ? 3 : 1));
  // Ask the server what this would become, a moment after the last key.
  const text = JSON.stringify(body);
  const [asked, setAsked] = useState("");
  useEffect(() => { const t = setTimeout(() => setAsked(full ? text : ""), 350); return () => clearTimeout(t); }, [text, full]);
  const plan = useQuery({ queryKey: ["admin", "work", "preview", kind, asked, again?.id], queryFn: () => apiPost<Preview>(`/company/requests/preview${again ? `?request_id=${again.id}` : ""}`, { kind, data: JSON.parse(asked) as Data }), enabled: !!asked, retry: false, staleTime: 0 });
  const send = useSave(() => (again ? apiPut<RequestDetail>(`/company/requests/${again.id}`, { data: body }) : apiPost<RequestDetail>("/company/requests", { kind, data: body })), "Request sent", (r) => { onClose(); navigate(`/admin/approvals/${(r as RequestDetail).id}`); });
  const ready = full && asked === text && plan.isSuccess;
  const chosen = types?.find((t) => t.id === body.type);
  const input = (k: string, more: React.ComponentProps<"input"> = {}) => <input data-testid={`ask-${k}`} value={String(d[k] ?? "")} onChange={(e) => set({ [k]: e.target.value })} className={FIELD} {...more} />;
  return (
    <form id="ask-form" onSubmit={(e) => { e.preventDefault(); if (ready) send.mutate(); }} className="space-y-4">
      {kind === "leave" && (
        <>
          <Field label="Kind of leave" help={chosen ? (chosen.left === null ? "Not paid, no limit" : `${days(chosen.left)} left in ${year}`) : undefined}><select data-testid="ask-type" value={String(body.type)} onChange={(e) => set({ type: e.target.value })} className={FIELD}>{types?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From">{input("start", { type: "date", onChange: (e) => set({ start: e.target.value, end: !d.end || String(d.end) < e.target.value || d.half ? e.target.value : d.end }) })}</Field>
            <Field label="To">{input("end", { type: "date", min: String(d.start), disabled: !!d.half })}</Field>
          </div>
          <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" data-testid="ask-half" checked={!!d.half} onChange={(e) => set({ half: e.target.checked, ...(e.target.checked && { end: d.start }) })} className="size-5 accent-(--primary)" /> Only half a day</label>
        </>
      )}
      {kind === "correction" && (
        <>
          <Field label="Which day">{input("day", { type: "date", max: todayIndia() })}</Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Came at">{input("first", { type: "time" })}</Field><Field label="Left at">{input("last", { type: "time" })}</Field></div>
        </>
      )}
      {kind === "other" && <><Field label="What do you need">{input("title", { maxLength: 70, placeholder: "For example: a new chair" })}</Field><Field label="Amount in ₹, if any">{input("amount", { type: "number", min: 1, inputMode: "numeric" })}</Field></>}
      <Field label={kind === "other" ? "Details" : "Reason"}><textarea data-testid="ask-reason" maxLength={500} rows={2} value={String(d.reason ?? "")} onChange={(e) => set({ reason: e.target.value })} className={cn(FIELD, "h-auto py-2.5")} /></Field>
      {asked && plan.isError && <p role="alert" data-testid="ask-problem" className="rounded-lg bg-(--bad)/10 px-3 py-2.5 text-sm font-semibold text-(--bad)">{errorMessage(plan.error)}</p>}
      {asked && plan.data && <div className="rounded-xl border border-border p-4"><p data-testid="ask-title" className="font-semibold">{plan.data.title}</p><p className="mt-3 mb-2 text-sm font-semibold text-muted-foreground">Who will answer</p><StepsPlan steps={plan.data.steps} /></div>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={onClose} className="h-11 px-4">Go back</Button><Button type="submit" data-testid="ask-send" disabled={!ready || send.isPending} className="h-11 px-5">{again ? "Send again" : "Send request"}</Button></div>
    </form>
  );
}

/** One window for every kind of request. `again` is a request that was sent back for changes. */
export default function Ask({ open, onClose, kind, day, again }: { open: boolean; onClose: () => void; kind: KindId; day?: string; again?: RequestDetail }) {
  return <Modal open={open} onClose={onClose} title={again ? "Change and send again" : TITLE[kind]} footer={null}>{open && <Form key={`${kind}${day ?? ""}`} kind={kind} day={day} again={again} onClose={onClose} />}</Modal>;
}
