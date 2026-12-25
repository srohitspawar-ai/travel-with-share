import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MyUpi, PayButton } from "@/components/Pay";
import PhoneInput from "@/components/PhoneInput";
import { apiPost } from "@/lib/api";
import { errorMessage, formatMoney, isMobile } from "@/lib/format";
import type { Parcel } from "@/lib/goods";

const CARD = "space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4";
const FIELD = "h-11 border-slate-700 bg-slate-900";

/** The truck owner sends the price settled in chat; it counts once the sender taps Agree. */
export function PriceBox({ parcel: p, onDone }: { parcel: Parcel; onDone: () => void }) {
  const [price, setPrice] = useState("");
  const [change, setChange] = useState(false);
  const send = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${p.id}/price`, { price: Number(price) }),
    onSuccess: () => {
      toast.success("Price sent to the sender");
      setChange(false);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const agree = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${p.id}/price/agree`, { price: p.offer }),
    onSuccess: () => {
      toast.success("Price agreed");
      onDone();
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      onDone();
    },
  });
  const amount = (n: number) => <b className="font-heading text-2xl text-emerald-300">{formatMoney(n, "INR")}</b>;

  if (p.price > 0)
    return (
      <div className={CARD} data-testid="price-agreed">
        <p className="text-sm text-slate-300">{p.mine ? "You pay" : "You get"} {amount(p.price)}</p>
        <p className="text-xs text-slate-400">{p.mine ? "Pay the truck owner directly by cash or UPI, not before pickup." : "The sender pays you directly by cash or UPI."}</p>
        {!p.mine && (p.status === "accepted" || p.status === "picked") && <MyUpi compact />}
        {p.mine && (p.status === "picked" || p.status === "delivered") && <PayButton path={`/goods/parcels/${p.id}/pay`} note={`Parcel ${p.what}`.slice(0, 50)} />}
      </div>
    );
  if (p.mine)
    return (
      <div className={CARD} data-testid="price-box">
        {p.offer ? (
          <>
            <p className="text-sm text-slate-300">The truck owner asks {amount(p.offer)}</p>
            <Button data-testid="price-agree" disabled={agree.isPending} onClick={() => agree.mutate()} className="h-11 w-full bg-emerald-500 text-white hover:bg-emerald-400">Agree to {formatMoney(p.offer, "INR")}</Button>
            <p className="text-xs text-slate-400">Not right? Tell them in the chat.</p>
          </>
        ) : (
          <p className="text-sm text-slate-300"><b className="text-white">Price:</b> ask in the chat. The truck owner then sends it here for you to agree.</p>
        )}
      </div>
    );
  return (
    <div className={CARD} data-testid="price-box">
      {p.offer && !change ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-300">You asked {amount(p.offer)}<br /><span className="text-xs text-slate-400">Waiting for the sender to agree</span></p>
          <Button data-testid="price-change" variant="outline" onClick={() => setChange(true)} className="h-10 border-slate-700">Change</Button>
        </div>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <p className="font-heading font-bold text-white">Your price</p>
          <div className="flex gap-2">
            <Input data-testid="price-input" type="number" inputMode="numeric" min={1} max={100000} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price for this parcel ₹" className={FIELD} />
            <Button type="submit" data-testid="price-send" disabled={!(Number(price) >= 1 && Number(price) <= 100000 && Number.isInteger(Number(price))) || send.isPending} className="h-11 bg-sky-500 text-white hover:bg-sky-400">Send price</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** After the truck owner accepts: who to call at pickup and who receives the parcel. */
export function ContactsForm({ parcel: p, onDone }: { parcel: Parcel; onDone: () => void }) {
  const [f, setF] = useState({ phone: "", name: p.receiver_name ?? "", receiver: p.receiver_phone ?? "" });
  const save = useMutation({
    mutationFn: () => apiPost(`/goods/parcels/${p.id}/contacts`, { sender_phone: f.phone.trim(), receiver_name: f.name.trim(), receiver_phone: f.receiver.trim() }),
    onSuccess: () => {
      toast.success("Saved");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const [tried, setTried] = useState(false);
  const noName = f.name.trim().length < 2;
  const ready = isMobile(f.phone) && !noName && isMobile(f.receiver);
  const label = (text: string) => <span className="mb-1 block text-xs font-semibold text-slate-200">{text} <span className="text-rose-400">*</span></span>;
  return (
    <form data-testid="contacts-form" className="space-y-2 rounded-2xl border-2 border-sky-500 bg-sky-500/10 p-4" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (ready) save.mutate(); }}>
      <p className="font-heading font-bold text-white">Who will receive the parcel?</p>
      <p className="text-xs text-slate-300">Fill in all 3 boxes marked <span className="text-rose-400">*</span> to get your pickup code.</p>
      <div>
        {label("Your mobile number")}
        <PhoneInput required showMissing={tried} testId="contact-phone" value={f.phone} onChange={(phone) => setF((v) => ({ ...v, phone }))} placeholder="Your mobile number" />
      </div>
      <div>
        {label("Receiver's name")}
        <Input data-testid="contact-receiver" aria-label="Receiver's name" aria-required aria-invalid={tried && noName} value={f.name} maxLength={60} onChange={(e) => setF((v) => ({ ...v, name: e.target.value }))} placeholder="Receiver's name" className={`h-11 bg-slate-900 ${tried && noName ? "border-rose-500" : "border-slate-700"}`} />
        {tried && noName && <p data-testid="contact-receiver-error" className="pt-1 text-xs text-rose-300">Enter the receiver's name</p>}
      </div>
      <div>
        {label("Receiver's mobile number")}
        <PhoneInput required showMissing={tried} testId="contact-receiver-phone" value={f.receiver} onChange={(receiver) => setF((v) => ({ ...v, receiver }))} placeholder="Receiver's mobile number" />
      </div>
      <Button type="submit" data-testid="contacts-save" disabled={save.isPending} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">Save</Button>
      <p className="text-xs text-slate-300">The truck owner sees your number now, and the receiver's only after pickup.</p>
    </form>
  );
}
