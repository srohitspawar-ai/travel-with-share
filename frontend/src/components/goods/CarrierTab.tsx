import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, ChevronRight, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PlacePicker from "@/components/PlacePicker";
import PhotoInput from "@/components/PhotoInput";
import { VerifiedBadge } from "@/components/goods/Checks";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage, formatDeparture, formatMoney, isMobile, toLocalInputValue } from "@/lib/format";
import PhoneInput from "@/components/PhoneInput";
import { PARCEL_STATUS, VEHICLE_KINDS, type Carrier, type CarrierDocs, type ParcelSummary, type Trip, type VehicleKind } from "@/lib/goods";
import type { Place } from "@/lib/types";

const FIELD = "h-11 border-slate-700 bg-slate-900";
const CARD = "space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4";

function ApplyForm({ carrier, docs, onSaved }: { carrier: Carrier | null; docs?: CarrierDocs; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: carrier?.name ?? "", phone: carrier?.phone ?? "", number: carrier?.vehicle_number ?? "" });
  const [kind, setKind] = useState<VehicleKind>(carrier?.vehicle_kind ?? "tempo");
  const [vehicle, setVehicle] = useState(docs?.vehicle_photo ?? "");
  const [licence, setLicence] = useState(docs?.licence_photo ?? "");
  const [rc, setRc] = useState(docs?.rc_photo ?? "");
  const [ok, setOk] = useState(false);
  const [share, setShare] = useState(false);
  const apply = useMutation({
    mutationFn: () => apiPost<Carrier>("/goods/carrier", { name: f.name.trim(), phone: f.phone.trim(), vehicle_kind: kind, vehicle_number: f.number.trim(), vehicle_photo: vehicle, licence_photo: licence, rc_photo: rc, declared: ok, share_docs: share }),
    onSuccess: () => {
      toast.success(carrier?.status === "rejected" ? "Sent for approval" : "Saved. You can publish now");
      qc.invalidateQueries({ queryKey: ["goods", "me"] });
      qc.removeQueries({ queryKey: ["goods-my-documents"] });
      onSaved?.();
    },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  const ready = f.name.trim().length >= 2 && isMobile(f.phone) && f.number.trim().length >= 6 && vehicle && licence && rc && ok && share;
  return (
    <form className={CARD} onSubmit={(e) => { e.preventDefault(); apply.mutate(); }}>
      <p className="font-heading font-bold text-white">{docs ? "Change vehicle or documents" : "Register your goods vehicle"}</p>
      <p className="text-xs text-slate-400">Then you can publish right away. Do not upload Aadhaar. You can cover your address and date of birth.</p>
      <Input data-testid="carrier-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your name" className={FIELD} />
      <PhoneInput testId="carrier-phone" value={f.phone} onChange={(phone) => setF({ ...f, phone })} placeholder="Mobile number" />
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(VEHICLE_KINDS) as VehicleKind[]).map((k) => (
          <button key={k} type="button" data-testid={`carrier-kind-${k}`} onClick={() => setKind(k)} className={cn("min-h-10 rounded-full border px-3 text-xs", kind === k ? "border-sky-500 bg-sky-500/15 text-sky-200" : "border-slate-700 text-slate-300")}>{VEHICLE_KINDS[k]}</button>
        ))}
      </div>
      <Input data-testid="carrier-number" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value.toUpperCase() })} placeholder="Truck number, e.g. MH 12 AB 1234" className={FIELD} />
      <PhotoInput testId="carrier-vehicle-photo" label="Photo of the vehicle with number plate" value={vehicle} onChange={setVehicle} />
      <PhotoInput testId="carrier-licence-photo" label="Photo of driving licence" value={licence} onChange={setLicence} />
      <PhotoInput testId="carrier-rc-photo" label="Photo of vehicle RC" value={rc} onChange={setRc} />
      <label className="flex items-start gap-2 text-xs text-slate-300">
        <input type="checkbox" data-testid="carrier-declare" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 size-4" />
        This is a goods vehicle, and its registration, insurance, permit (if needed) and my licence are valid.
      </label>
      <label className="flex items-start gap-2 text-xs text-slate-300">
        <input type="checkbox" data-testid="carrier-share" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-0.5 size-4" />
        Everyone can see my truck photo and number. Senders whose parcel I accept can see my licence and RC to check me.
      </label>
      <Button type="submit" data-testid="carrier-submit" disabled={!ready || apply.isPending} className="h-12 w-full bg-sky-500 text-white hover:bg-sky-400">{carrier?.status === "rejected" ? "Send for approval" : "Save and continue"}</Button>
    </form>
  );
}

/** Required before every publish: the saved truck number and documents, opened with a tap. */
function DocumentsStep({ carrier, confirmed, onConfirm, onChange }: { carrier: Carrier; confirmed: boolean; onConfirm: () => void; onChange: (docs: CarrierDocs) => void }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["goods-my-documents"], queryFn: () => apiGet<CarrierDocs>("/goods/carrier/documents"), enabled: open, staleTime: 300_000 });
  return (
    <div className={cn("space-y-3 rounded-xl border-2 p-3", confirmed ? "border-emerald-500/60 bg-emerald-500/10" : "border-rose-500 bg-rose-500/10")}>
      <button type="button" data-testid="docs-step" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-3 text-left">
        {confirmed ? <CheckCircle2 className="size-6 shrink-0 text-emerald-400" /> : <FileCheck2 className="size-6 shrink-0 text-rose-300" />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">Vehicle and documents {!confirmed && <span className="text-rose-300">(required)</span>}</span>
          <span className="block text-xs text-slate-300"><b className="font-mono">{carrier.vehicle_number}</b> · {confirmed ? "Checked" : "Tap to open and check"}</span>
        </span>
        <ChevronRight className={cn("size-5 shrink-0 text-slate-400 transition-transform", open && "rotate-90")} />
      </button>
      {open && q.isError && <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load your documents")}</p>}
      {open && q.isPending && <div className="h-32 animate-pulse rounded-lg bg-slate-900" />}
      {open && q.data && (
        <div className="space-y-3" data-testid="docs-step-body">
          <p className="flex flex-wrap items-center gap-2 text-sm text-white">{q.data.name} · {VEHICLE_KINDS[q.data.vehicle_kind]} <VerifiedBadge verified={q.data.status === "approved"} /></p>
          {[["Vehicle", q.data.vehicle_photo], ["Driving licence", q.data.licence_photo], ["Vehicle RC", q.data.rc_photo]].map(([label, src]) => (
            <figure key={label}>
              <figcaption className="pb-1 text-xs text-slate-300">{label}</figcaption>
              <img src={src} alt={label} className="max-h-56 w-full rounded-lg object-contain" />
            </figure>
          ))}
          <p className="text-xs text-slate-300">The sender checks these before giving you a parcel.</p>
          <Button type="button" data-testid="docs-step-ok" onClick={() => { onConfirm(); setOpen(false); }} className="h-11 w-full bg-emerald-500 text-white hover:bg-emerald-400">These are correct</Button>
          <Button type="button" variant="outline" data-testid="docs-step-change" onClick={() => onChange(q.data)} className="h-10 w-full border-slate-700">Change vehicle or documents</Button>
        </div>
      )}
    </div>
  );
}

/** One hour from now, so the box is never empty (an empty one looks blank on iPhone). */
const soon = () => toLocalInputValue(new Date(Date.now() + 3_600_000));

function PublishForm({ carrier, onChange }: { carrier: Carrier; onChange: (docs: CarrierDocs) => void }) {
  const [docsOk, setDocsOk] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [f, setF] = useState({ when: soon(), kg: "", price: "", note: "" });
  const publish = useMutation({
    mutationFn: () => apiPost<Trip>("/goods/trips", { pickup: from, destination: to, departure_at: new Date(f.when).toISOString(), space_kg: Number(f.kg), price: Number(f.price), note: f.note.trim() }),
    onSuccess: () => {
      toast.success("Your free space is published");
      qc.invalidateQueries({ queryKey: ["goods"] });
      navigate("/my-rides?type=goods");
    },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  const ready = docsOk && from && to && f.when && Number(f.kg) >= 1 && Number(f.price) >= 1;
  return (
    <form className={CARD} onSubmit={(e) => { e.preventDefault(); publish.mutate(); }}>
      <p className="font-heading font-bold text-white">I have space</p>
      <DocumentsStep carrier={carrier} confirmed={docsOk} onConfirm={() => setDocsOk(true)} onChange={onChange} />
      <PlacePicker id="pickup" title="From" accent="#0EA5E9" value={from} onChange={setFrom} near={to?.point} showNearby={false} />
      <PlacePicker id="destination" title="To" accent="#10B981" value={to} onChange={setTo} near={from?.point} showNearby={false} />
      <label className="block text-xs text-slate-400">
        When do you leave?
        <input data-testid="trip-when" type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} className="mt-1 h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white [color-scheme:dark]" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Input data-testid="trip-kg" type="number" inputMode="numeric" value={f.kg} onChange={(e) => setF({ ...f, kg: e.target.value })} placeholder="Free space (kg)" className={FIELD} />
        <Input data-testid="trip-price" type="number" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="Price per parcel ₹" className={FIELD} />
      </div>
      <Input data-testid="trip-note" value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Note (optional)" className={FIELD} />
      {!docsOk && <p className="text-center text-xs text-rose-300">Open and check your documents first.</p>}
      <Button type="submit" data-testid="trip-publish" disabled={!ready || publish.isPending} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">Publish</Button>
    </form>
  );
}

export default function CarrierTab({ carrier }: { carrier: Carrier | null }) {
  const qc = useQueryClient();
  const trips = useQuery({ queryKey: ["goods", "trips", "mine"], queryFn: () => apiGet<Trip[]>("/goods/trips/mine") });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 15_000 });
  const cancel = useMutation({
    mutationFn: (id: string) => apiDelete(`/goods/trips/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goods"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const finish = useMutation({
    mutationFn: (id: string) => apiPost(`/goods/trips/${id}/finish`),
    onSuccess: () => {
      toast.success("Trip finished. You can publish the next one");
      qc.invalidateQueries({ queryKey: ["goods"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const [editing, setEditing] = useState<CarrierDocs | null>(null);
  const agree = useMutation({
    mutationFn: () => apiPost("/goods/carrier/share"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goods", "me"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!carrier || carrier.status === "rejected")
    return (
      <div className="space-y-3">
        {carrier && <p data-testid="carrier-rejected" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">Not approved. {carrier.note} You can send them again.</p>}
        <ApplyForm carrier={carrier} />
      </div>
    );
  if (carrier.status === "pending" && carrier.needs_approval)
    return <p data-testid="carrier-pending" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">Your documents are waiting for approval. You will get an alert.</p>;
  if (!carrier.share_docs)
    return (
      <div className={CARD} data-testid="carrier-agree">
        <p className="font-heading font-bold text-white">One more step</p>
        <p className="text-sm text-slate-300">You no longer need to wait for approval. Everyone will see your truck photo and number. Senders whose parcel you accept will see your licence and RC to check you.</p>
        <Button data-testid="carrier-agree-button" disabled={agree.isPending} onClick={() => agree.mutate()} className="h-12 w-full bg-sky-500 text-white hover:bg-sky-400">I agree, continue</Button>
      </div>
    );
  const active = trips.data?.filter((t) => !t.over) ?? [];
  return (
    <div className="space-y-3">
      {trips.isPending ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />
      ) : active.length > 0 ? (
        <p data-testid="one-trip-note" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">You have an active goods trip. Finish or cancel it to publish another.</p>
      ) : editing ? (
        <>
          <ApplyForm carrier={carrier} docs={editing} onSaved={() => setEditing(null)} />
          <Button variant="ghost" onClick={() => setEditing(null)} className="w-full text-slate-300">Back</Button>
        </>
      ) : (
        <PublishForm carrier={carrier} onChange={setEditing} />
      )}
      {active.map((t) => (
        <div key={t.id} data-testid={`my-trip-${t.id}`} className={CARD}>
          <p className="text-sm text-white">{t.pickup.label.split(",")[0]} → {t.destination.label.split(",")[0]} · {formatDeparture(t.departure_at)}</p>
          <p className="text-xs text-slate-400">{t.pickup.label} → {t.destination.label}</p>
          <p className="text-sm text-slate-300">{t.free_kg} of {t.space_kg} kg free · {formatMoney(t.price, "INR")}</p>
          {parcels.data?.filter((p) => !p.mine && p.trip_id === t.id && ["requested", "accepted", "picked"].includes(p.status)).map((p) => (
            <Link key={p.id} to={`/goods/parcels/${p.id}`} data-testid={`trip-parcel-${p.id}`} className="block rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
              <p className="flex justify-between gap-2 text-sm font-semibold text-white">{p.other_name} · {p.what} <span className="shrink-0 text-amber-200">{p.status === "requested" ? "Tap to accept" : PARCEL_STATUS[p.status]}</span></p>
              <p className="text-xs text-slate-300">{p.from_label.split(",")[0]} → {p.to_label.split(",")[0]} · {p.weight_kg} kg</p>
            </Link>
          ))}
          {(new Date(t.departure_at) <= new Date() || parcels.data?.some((p) => p.trip_id === t.id && p.status === "delivered")) && <Button data-testid={`trip-finish-${t.id}`} disabled={finish.isPending} onClick={() => window.confirm("Have you reached and finished this trip?") && finish.mutate(t.id)} className="h-11 w-full bg-emerald-500 text-white hover:bg-emerald-400">Finish trip</Button>}
          <Button variant="outline" disabled={cancel.isPending} onClick={() => window.confirm("Cancel this trip?") && cancel.mutate(t.id)} className="h-9 w-full border-slate-700">Cancel trip</Button>
        </div>
      ))}
    </div>
  );
}
