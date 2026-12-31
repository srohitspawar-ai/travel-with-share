import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Phone, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PhotoInput from "@/components/PhotoInput";
import { DocumentsCheck } from "@/components/goods/Checks";
import { ContactsForm, PriceBox } from "@/components/goods/Agree";
import Chat, { ChatCard } from "@/components/Chat";
import WhereIsParcel from "@/components/goods/WhereIsParcel";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CARRIER_QUICK, SENDER_QUICK } from "@/lib/chatText";
import { errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import { PARCEL_STATUS, type Parcel, type ParcelPhotos } from "@/lib/goods";

const CARD = "space-y-2 rounded-2xl border border-slate-800 bg-panel p-4";
const NEEDS = { documents: "The sender checks your documents", contacts: "The sender adds the receiver's details", price: "Send your price, and the sender agrees" } as const;
const STEPS = ["requested", "accepted", "picked", "delivered"] as const;

function CodeStep({ parcel, step, onDone }: { parcel: Parcel; step: "pickup" | "deliver"; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [photo, setPhoto] = useState("");
  const [checked, setChecked] = useState(false);
  const okToSend = step === "deliver" || checked;
  const send = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${parcel.id}/${step}`, { code, photo, parcel_checked: checked }),
    onSuccess: () => {
      toast.success(step === "pickup" ? "Parcel picked up" : "Delivered");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form className={CARD} onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <p className="font-heading font-bold text-white">{step === "pickup" ? "Pick up the parcel" : "Deliver the parcel"}</p>
      <p className="text-xs text-slate-400">{step === "pickup" ? "Open and check the parcel. Take a photo, then ask the sender for the pickup code. After this, the sender can see your live location until delivery." : `Hand it to ${parcel.receiver_name ?? "the receiver"}. Take a photo, then ask for the delivery code.`}</p>
      <PhotoInput testId={`${step}-photo`} label={step === "pickup" ? "Photo at pickup" : "Photo at delivery"} value={photo} onChange={setPhoto} />
      {step === "pickup" && (
        <label className="flex items-start gap-2 text-sm text-white">
          <input type="checkbox" data-testid="pickup-checked" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
          I looked inside. It matches the photo and nothing is banned.
        </label>
      )}
      <Input data-testid={`${step}-code`} value={code} inputMode="numeric" maxLength={4} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="4-digit code" className="h-12 border-slate-700 bg-slate-900 text-center font-mono text-2xl tracking-[0.3em]" />
      <Button type="submit" data-testid={`${step}-submit`} disabled={!okToSend || !photo || code.length !== 4 || send.isPending} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">{step === "pickup" ? "I have the parcel" : "Complete delivery"}</Button>
    </form>
  );
}

/** Carrier's phone sends where it is while this is on. */
function ShareLocation({ id }: { id: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    let sentAt = 0;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        if (Date.now() - sentAt < 20_000) return;
        sentAt = Date.now();
        apiPost(`/goods/parcels/${id}/location`, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }).catch(() => {});
      },
      () => {
        toast.error("Allow location access to share where you are");
        setOn(false);
      },
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [on, id]);
  return (
    <div className={CARD}>
      <Button data-testid="parcel-share-location" onClick={() => setOn(!on)} className={cn("h-11 w-full text-white", on ? "bg-rose-500 hover:bg-rose-400" : "bg-sky-500 hover:bg-sky-400")}>{on ? "Stop sharing location" : "Share my live location"}</Button>
      <p className="text-xs text-slate-400">Before pickup, the sender can see it while this page is open.</p>
    </div>
  );
}

function RateBox({ id, other, onDone }: { id: string; other: string; onDone: () => void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const rate = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${id}/rating`, { stars, comment: comment.trim() || null }),
    onSuccess: () => {
      toast.success("Thanks for your rating");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className={CARD}>
      <p className="font-heading font-bold text-white">Rate {other}</p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" data-testid={`parcel-star-${n}`} aria-label={`${n} stars`} onClick={() => setStars(n)} className="p-1"><Star className={cn("size-8", n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-600")} /></button>
        ))}
      </div>
      <Input value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" className="h-10 border-slate-700 bg-slate-900" />
      <Button data-testid="parcel-rate" disabled={!stars || rate.isPending} onClick={() => rate.mutate()} className="w-full bg-amber-500 text-slate-950 hover:bg-amber-400">Submit rating</Button>
    </div>
  );
}

function CodeCard({ title, code, help }: { title: string; code: string; help: string }) {
  return (
    <div className="space-y-1 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 text-center">
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="font-mono text-4xl font-bold tracking-[0.4em] text-white">{code}</p>
      <p className="text-xs text-slate-300">{help}</p>
    </div>
  );
}

export default function GoodsParcel() {
  const { id = "" } = useParams();
  const chatting = useSearchParams()[0].get("chat") === "1";
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["goods", "parcel", id], queryFn: async (): Promise<Parcel> => ({ ...{ needs: [], chat_open: false }, ...(await apiGet<Parcel>(`/goods/parcels/${id}`)) }), refetchInterval: 10_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["goods"] });
  const act = useMutation({ mutationFn: (what: "accept" | "cancel") => apiPost(`/goods/parcels/${id}/${what}`), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const report = useMutation({ mutationFn: (reason: string) => apiPost(`/goods/parcels/${id}/report`, { reason }), onSuccess: () => { toast.success("Report sent"); }, onError: (e) => toast.error(errorMessage(e, "Write a little more")) });
  const block = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${id}/block`),
    onSuccess: () => {
      toast.success("Blocked");
      qc.invalidateQueries({ queryKey: ["blocks"] });
      refresh();
      navigate("/goods?tab=mine");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const p = q.data;
  // Photos are large and change only when the status does, so they are not part of the 10-second refresh.
  const pics = useQuery({ queryKey: ["parcel-photos", id, p?.status], queryFn: () => apiGet<ParcelPhotos>(`/goods/parcels/${id}/photos`), enabled: !!p, staleTime: Infinity, placeholderData: keepPreviousData }).data;
  if (q.isError) return <p className="text-sm text-rose-300">{errorMessage(q.error, "Parcel not found")}</p>;
  if (!p) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;
  const at = STEPS.indexOf(p.status as (typeof STEPS)[number]);
  const photos = [["Parcel", pics?.photo], ["At pickup", pics?.pickup_photo], ["At delivery", pics?.delivery_photo]].filter((x): x is [string, string] => !!x[1]);
  const safety = (
    <div className="flex justify-center gap-6">
      <button type="button" data-testid="parcel-report" onClick={() => { const reason = window.prompt("What happened?"); if (reason) report.mutate(reason); }} className="min-h-10 text-xs text-slate-300 underline">Report a problem</button>
      <button type="button" data-testid="parcel-block" disabled={block.isPending} onClick={() => window.confirm(`Block ${p.other_name}? You will not see or contact each other, and open requests are cancelled.`) && block.mutate()} className="min-h-10 text-xs font-semibold text-rose-300 underline">Block {p.other_name}</button>
    </div>
  );
  if (chatting && p.chat_open)
    return <Chat path={`/goods/parcels/${p.id}`} page={`/goods/parcels/${p.id}`} name={p.other_name} about={`${p.what}, ${p.from_label.split(",")[0]} → ${p.to_label.split(",")[0]}`} isMine={(who) => who !== p.other_id} quick={p.mine ? SENDER_QUICK : CARRIER_QUICK} empty="Agree the price and the pickup place here." warning={p.mine ? "Don't pay before pickup. Never share your codes in chat." : "Don't ask for money before pickup. Take the pickup code only when you have the parcel."} />;
  return (
    <div className="space-y-3" data-testid="parcel-page">
      <Link to="/goods?tab=mine" className="inline-flex items-center gap-1 text-sm text-slate-400"><ArrowLeft className="size-4" /> My parcels</Link>
      <h1 className="font-heading text-2xl font-extrabold text-white">{p.what}</h1>
      <p className="text-sm text-slate-300"><b className="text-white">{p.weight_kg} kg</b> · {p.from_label.split(",")[0]} → {p.to_label.split(",")[0]}</p>
      <p data-testid="parcel-status" className="text-sm font-semibold text-emerald-300">{PARCEL_STATUS[p.status]}</p>
      {at >= 0 && <div className="grid grid-cols-4 gap-1">{STEPS.map((s, i) => <div key={s} className={cn("h-1.5 rounded-full", i <= at ? "bg-emerald-500" : "bg-slate-800")} />)}</div>}

      {p.chat_open && <ChatCard path={`/goods/parcels/${p.id}`} page={`/goods/parcels/${p.id}`} name={p.other_name} />}
      {p.check_docs && <DocumentsCheck parcelId={p.id} onChecked={refresh} onRefuse={() => window.confirm("Cancel this request?") && act.mutate("cancel")} />}
      {p.mine && !p.check_docs && p.needs.includes("contacts") && <ContactsForm parcel={p} onDone={refresh} />}
      {p.mine && <WhereIsParcel parcel={p} />}
      {p.pickup_code && <CodeCard title="Pickup code" code={p.pickup_code} help="Tell the carrier when you hand over the parcel." />}
      {p.status === "picked" && p.delivery_code && <CodeCard title="Delivery code" code={p.delivery_code} help={`Send this only to ${p.receiver_name ?? "the receiver"}. They tell it to the carrier on receiving the parcel.`} />}
      {!p.mine && p.status === "accepted" && !!p.needs.length && (
        <div data-testid="waiting-for" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <p className="font-semibold">Before pickup:</p>
          <ul className="list-disc pl-5">{p.needs.map((n) => <li key={n}>{NEEDS[n]}</li>)}</ul>
        </div>
      )}
      {!p.mine && p.status === "accepted" && !p.needs.length && <CodeStep key="pickup" parcel={p} step="pickup" onDone={refresh} />}
      {!p.mine && p.status === "picked" && <CodeStep key="deliver" parcel={p} step="deliver" onDone={refresh} />}
      {!p.mine && p.status === "requested" && (
        <div className="grid grid-cols-2 gap-2">
          <Button data-testid="parcel-accept" disabled={act.isPending} onClick={() => act.mutate("accept")} className="h-12 bg-emerald-500 text-white hover:bg-emerald-400">Accept</Button>
          <Button data-testid="parcel-refuse" variant="outline" disabled={act.isPending} onClick={() => act.mutate("cancel")} className="h-12 border-slate-700">Refuse</Button>
        </div>
      )}
      {p.status === "delivered" && !p.rated && <RateBox id={p.id} other={p.other_name} onDone={refresh} />}

      {(p.price > 0 || p.status === "requested" || p.status === "accepted") && <PriceBox parcel={p} onDone={refresh} />}

      <div className={CARD}>
        <p className="text-sm text-slate-300">Leaves {formatDeparture(p.departure_at)}{p.value > 0 && ` · value ${formatMoney(p.value, "INR")}`}</p>
        <p className="text-sm text-slate-300">{p.mine ? "Carrier" : "Sender"}: <b>{p.other_name}</b>{p.mine && p.vehicle_number ? ` · ${p.vehicle_number}` : ""}</p>
        {p.other_phone && <a href={`tel:${p.other_phone}`} className="flex items-center gap-2 text-sm text-sky-300"><Phone className="size-4" /> {p.other_phone}</a>}
        {p.receiver_name && <p className="text-sm text-slate-300">Receiver: <b>{p.receiver_name}</b></p>}
        {p.receiver_phone && <a href={`tel:${p.receiver_phone}`} className="flex items-center gap-2 text-sm text-sky-300"><Phone className="size-4" /> {p.receiver_phone}</a>}
        <div className="flex gap-2">
          {photos.map(([label, src]) => (
            <figure key={label} className="min-w-0 flex-1">
              <img src={src} alt={label} className="h-24 w-full rounded-lg object-cover" />
              <figcaption className="text-center text-[11px] text-slate-400">{label}</figcaption>
            </figure>
          ))}
        </div>
        {pics && photos.length === 0 && <p data-testid="photos-removed" className="text-sm text-slate-400">Photos are removed 30 days after a parcel is finished.</p>}
      </div>

      {!p.mine && p.status === "accepted" && <ShareLocation id={p.id} />}

      {((p.mine && (p.status === "requested" || p.status === "accepted")) || (!p.mine && p.status === "accepted")) && (
        <Button data-testid="parcel-cancel" variant="ghost" disabled={act.isPending} onClick={() => window.confirm("Are you sure?") && act.mutate("cancel")} className="w-full text-rose-300">{p.mine ? "Cancel request" : "Refuse this parcel"}</Button>
      )}
      {safety}
    </div>
  );
}
