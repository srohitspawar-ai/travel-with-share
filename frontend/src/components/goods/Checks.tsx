import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { DocumentCheck, VehicleCheck as Vehicle } from "@/lib/goods";

const RED = "space-y-3 rounded-2xl border-2 border-rose-500 bg-rose-500/10 p-4";

export function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300"><ShieldCheck className="size-3.5" /> Verified</span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300"><ShieldAlert className="size-3.5" /> Not verified yet</span>
  );
}

function Title({ children }: { children: string }) {
  return <p className="flex items-center gap-2 font-heading font-bold text-rose-200"><ShieldAlert className="size-5 shrink-0" /> {children}</p>;
}

function Tick({ checked, onChange, testId, children }: { checked: boolean; onChange: (v: boolean) => void; testId: string; children: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-white">
      <input type="checkbox" data-testid={testId} checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
      {children}
    </label>
  );
}

/** Before asking to send: look at the truck and its number. */
export function VehicleCheck({ tripId, onChecked }: { tripId: string; onChecked: () => void }) {
  const [ok, setOk] = useState(false);
  const q = useQuery({ queryKey: ["goods-vehicle", tripId], queryFn: () => apiGet<Vehicle>(`/goods/trips/${tripId}/vehicle`), staleTime: 60_000 });
  if (q.isError) return <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load the vehicle")}</p>;
  if (!q.data) return <div className="h-48 animate-pulse rounded-2xl bg-slate-900" />;
  return (
    <div className={RED} data-testid="vehicle-check">
      <Title>Check this vehicle first</Title>
      <img src={q.data.vehicle_photo} alt="Vehicle" className="max-h-64 w-full rounded-lg object-contain" />
      <p className="flex flex-wrap items-center gap-2 text-sm text-white"><b className="font-mono text-lg">{q.data.vehicle_number}</b> <VerifiedBadge verified={q.data.verified} /></p>
      {!q.data.verified && <p className="text-xs text-rose-200">We have not checked this carrier. Look carefully, and do not pay before pickup.</p>}
      <Tick checked={ok} onChange={setOk} testId="vehicle-check-tick">The number in the photo matches the number shown here.</Tick>
      <Button data-testid="vehicle-check-next" disabled={!ok} onClick={onChecked} className="h-11 w-full bg-sky-500 text-white hover:bg-sky-400">Continue</Button>
    </div>
  );
}

/** After the carrier accepts: look at licence and RC, then the sender adds contact details. */
export function DocumentsCheck({ parcelId, onChecked, onRefuse }: { parcelId: string; onChecked: () => void; onRefuse: () => void }) {
  const [ok, setOk] = useState(false);
  const q = useQuery({ queryKey: ["goods-documents", parcelId], queryFn: () => apiGet<DocumentCheck>(`/goods/parcels/${parcelId}/documents`), gcTime: 0 });
  const done = useMutation({ mutationFn: () => apiPost(`/goods/parcels/${parcelId}/checked`), onSuccess: onChecked, onError: (e) => toast.error(errorMessage(e)) });
  if (q.isError) return <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load the documents")}</p>;
  if (!q.data) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;
  const d = q.data;
  return (
    <div className={RED} data-testid="documents-check">
      <Title>Check documents before you give the parcel</Title>
      <p className="flex flex-wrap items-center gap-2 text-sm text-white"><b>{d.carrier_name}</b> · <b className="font-mono">{d.vehicle_number}</b> <VerifiedBadge verified={d.verified} /></p>
      {[["Vehicle", d.vehicle_photo], ["Driving licence", d.licence_photo], ["Vehicle RC", d.rc_photo]].map(([label, src]) => (
        <figure key={label} className="relative overflow-hidden rounded-lg">
          <figcaption className="pb-1 text-xs text-slate-300">{label}</figcaption>
          <img src={src} alt={label} className="max-h-72 w-full object-contain" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs font-bold text-white">ONLY FOR CHECKING · Travel With Share</span>
        </figure>
      ))}
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-rose-100">
        <li>Name on the licence is {d.carrier_name}</li>
        <li>Truck number is the same in the photo and the RC</li>
        <li>Licence and RC are not expired</li>
      </ul>
      <Tick checked={ok} onChange={setOk} testId="documents-check-tick">I checked these documents and they look right.</Tick>
      <Button data-testid="documents-check-ok" disabled={!ok || done.isPending} onClick={() => done.mutate()} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">Documents are fine</Button>
      <Button data-testid="documents-check-refuse" variant="outline" onClick={onRefuse} className="h-11 w-full border-rose-500/60 text-rose-200">Something is wrong: cancel</Button>
    </div>
  );
}
