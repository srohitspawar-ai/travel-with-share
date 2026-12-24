import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PlacePicker from "@/components/PlacePicker";
import PhotoInput from "@/components/PhotoInput";
import MyGoods from "@/components/goods/MyGoods";
import { VehicleCheck, VerifiedBadge } from "@/components/goods/Checks";
import ReviewsButton from "@/components/Reviews";
import { apiGet, apiPost } from "@/lib/api";
import { km } from "@/lib/nearbyDirect";
import { errorMessage, formatDeparture, formatMoney, isMobile } from "@/lib/format";
import PhoneInput from "@/components/PhoneInput";
import { BANNED, MAX_VALUE, VEHICLE_KINDS, type ParcelSummary, type Trip } from "@/lib/goods";
import type { Place } from "@/lib/types";

const FIELD = "h-11 border-slate-700 bg-slate-900";

function SendForm({ trip, from, to }: { trip: Trip; from: Place; to: Place }) {
  const navigate = useNavigate();
  const { user } = useUser();
  const [f, setF] = useState({ what: "", weight: "", value: "", phone: "", receiver: "", receiverPhone: "" });
  const [photo, setPhoto] = useState("");
  const [ok, setOk] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((v) => ({ ...v, [k]: e.target.value }));
  const send = useMutation({
    mutationFn: () =>
      apiPost<ParcelSummary>(`/goods/trips/${trip.id}/parcels`, {
        what: f.what.trim(), weight_kg: Number(f.weight), value: Number(f.value || 0), photo,
        sender_name: user?.firstName || user?.fullName || user?.primaryEmailAddress?.emailAddress.split("@")[0] || "Sender", sender_phone: f.phone.trim(),
        receiver_name: f.receiver.trim(), receiver_phone: f.receiverPhone.trim(), nothing_banned: ok, vehicle_checked: true, pickup: from, drop: to,
      }),
    onSuccess: (p) => {
      toast.success("Request sent to the carrier");
      navigate(`/goods/parcels/${p.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  const ready = f.what.trim().length >= 3 && Number(f.weight) >= 1 && Number(f.value) <= MAX_VALUE && isMobile(f.phone) && f.receiver.trim().length >= 2 && isMobile(f.receiverPhone) && photo && ok;
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <Input data-testid="parcel-what" value={f.what} onChange={set("what")} placeholder="What are you sending?" className={FIELD} />
      <div className="grid grid-cols-2 gap-2">
        <Input data-testid="parcel-weight" type="number" inputMode="numeric" value={f.weight} onChange={set("weight")} placeholder="Weight (kg)" className={FIELD} />
        <Input data-testid="parcel-value" type="number" inputMode="numeric" value={f.value} onChange={set("value")} placeholder={`Value ₹ (max ${MAX_VALUE})`} className={FIELD} />
      </div>
      <PhotoInput testId="parcel-photo" label="Photo of the parcel" value={photo} onChange={setPhoto} />
      <PhoneInput testId="parcel-phone" value={f.phone} onChange={(phone) => setF((v) => ({ ...v, phone }))} placeholder="Your mobile number" />
      <Input data-testid="parcel-receiver" value={f.receiver} onChange={set("receiver")} placeholder="Receiver's name" className={FIELD} />
      <PhoneInput testId="parcel-receiver-phone" value={f.receiverPhone} onChange={(receiverPhone) => setF((v) => ({ ...v, receiverPhone }))} placeholder="Receiver's mobile number" />
      <label className="flex items-start gap-2 text-xs text-slate-300">
        <input type="checkbox" data-testid="parcel-declare" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 size-4" />
        My parcel has nothing banned: {BANNED}.
      </label>
      <Button type="submit" data-testid="parcel-send" disabled={!ready || send.isPending} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">Ask to send{trip.price > 0 && ` · ${formatMoney(trip.price, "INR")}`}</Button>
      <p className="text-center text-xs text-slate-400">{trip.price > 0 ? "Pay the carrier directly by cash or UPI." : "After the carrier accepts, call them and agree the price before pickup."}</p>
    </form>
  );
}

export default function SendTab() {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [chosen, setChosen] = useState("");
  const [checked, setChecked] = useState("");
  // Vehicles are listed only for a searched route, never to everyone.
  const qs = from && to ? `from_lat=${from.point.lat}&from_lng=${from.point.lng}&to_lat=${to.point.lat}&to_lng=${to.point.lng}` : "";
  const q = useQuery({ queryKey: ["goods", "trips", qs], queryFn: () => apiGet<Trip[]>(`/goods/trips?${qs}`), enabled: !!qs, refetchInterval: 30_000 });
  // Nothing found: maybe the vehicle goes to another village with the same name.
  const names = from && to ? `&from_name=${encodeURIComponent(from.label)}&to_name=${encodeURIComponent(to.label)}` : "";
  const same = useQuery({
    queryKey: ["goods", "same-name", qs],
    queryFn: () => apiGet<{ pickup: Place; destination: Place }[]>(`/goods/trips/same-name?${qs}${names}`),
    enabled: !!qs && q.data?.length === 0,
    refetchInterval: 30_000,
  });
  const others = q.data?.length === 0 ? (same.data ?? []) : [];
  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
        <PlacePicker id="pickup" title="From" accent="#0EA5E9" value={from} onChange={setFrom} near={to?.point} showNearby={false} />
        <PlacePicker id="destination" title="To" accent="#10B981" value={to} onChange={setTo} near={from?.point} showNearby={false} />
      </div>
      {/* What I already have going on. */}
      <MyGoods past={false} />
      {!qs && <p data-testid="goods-search-hint" className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-sm text-slate-300">Choose From and To to see vehicles going your way.</p>}
      {qs && q.isPending && <div className="h-32 animate-pulse rounded-2xl bg-slate-900" />}
      {q.data && q.data.length > 0 && <h2 className="font-heading text-sm font-semibold uppercase tracking-wide text-slate-400">Vehicles with space</h2>}
      {q.isError && <p className="text-sm text-rose-300">Could not load the trips.</p>}
      {from && to && others.length > 0 && (
        <div data-testid="goods-same-name" className="space-y-2 rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-4">
          <p className="font-heading font-bold text-amber-100">Did you mean another place with this name?</p>
          <p className="text-sm text-slate-300">There is a vehicle, but it goes to a different one.</p>
          {others.map((o, i) => (
            <div key={i} className="space-y-2 rounded-xl bg-slate-900 p-3">
              <p className="text-sm text-white">{o.pickup.label.split(",")[0]} → <b>{o.destination.label}</b></p>
              <p className="text-xs text-slate-400">
                {Math.round(km(o.pickup.point.lat, o.pickup.point.lng, o.destination.point.lat, o.destination.point.lng))} km trip · {Math.round(km(to.point.lat, to.point.lng, o.destination.point.lat, o.destination.point.lng))} km away from the {to.label.split(",")[0]} you chose
              </p>
              <Button data-testid={`goods-use-place-${i}`} onClick={() => { setFrom(o.pickup); setTo(o.destination); }} className="h-11 w-full bg-amber-500 font-bold text-slate-950 hover:bg-amber-400">Yes, use this place</Button>
            </div>
          ))}
        </div>
      )}
      {q.data?.length === 0 && !others.length && <p data-testid="goods-no-trips" className="text-sm text-slate-400">No goods vehicle on this route yet. Some villages have the same name, so check that From and To show the right district.</p>}
      {q.data?.map((t) => (
        <div key={t.id} data-testid={`goods-trip-${t.id}`} className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <p className="flex items-center gap-2 font-heading font-bold text-white"><Truck className="size-4 text-amber-400" /> {t.carrier_name} · {VEHICLE_KINDS[t.vehicle_kind]}</p>
          <VerifiedBadge verified={t.verified} />
          {t.rating != null && <ReviewsButton path={`/users/${t.carrier_id}/reviews`} average={t.rating} count={t.rating_count} name={t.carrier_name} />}
          <p className="text-sm text-slate-300">{t.pickup.label.split(",")[0]} → {t.destination.label.split(",")[0]} · {formatDeparture(t.departure_at)}</p>
          <p className="text-sm text-slate-300"><b className="font-heading text-xl text-emerald-300">{t.free_kg} kg</b> free{t.price > 0 && ` · ${formatMoney(t.price, "INR")} per parcel`}</p>
          {t.note && <p className="text-xs text-slate-400">{t.note}</p>}
          {from && to && (chosen === t.id ? (checked === t.id ? <SendForm trip={t} from={from} to={to} /> : <VehicleCheck tripId={t.id} onChecked={() => setChecked(t.id)} />) : <Button data-testid={`goods-choose-${t.id}`} onClick={() => setChosen(t.id)} className="h-11 w-full bg-sky-500 text-white hover:bg-sky-400">Send with this vehicle</Button>)}
        </div>
      ))}
    </div>
  );
}
