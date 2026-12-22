import { toast } from "sonner";
import { Link2, Share2 } from "lucide-react";
import { PARTICIPATION } from "@/lib/format";
import type { Participation } from "@/lib/types";

export function rideShareUrl(id: string): string {
  return `${window.location.origin}/ride/${id}`;
}

export function shareText(p: Participation, from: string, to: string): string {
  return `${PARTICIPATION[p].invite}\n${from.split(",")[0]} → ${to.split(",")[0]} on TRAVEL WITH SHARE`;
}

/** WhatsApp share (wa.me deep link, works on Android, iPhone and desktop) + copy link. */
export default function ShareRideButton({ id, participation, from, to, testId }: { id: string; participation: Participation; from: string; to: string; testId: string }) {
  const url = rideShareUrl(id);
  const text = `${shareText(participation, from, to)}\n${url}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Ride link copied");
    } catch {
      toast.error("Copy failed — long-press the WhatsApp button instead");
    }
  };
  return (
    <div className="flex gap-2">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`${testId}-whatsapp`}
        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] text-sm font-semibold text-[#07210F] transition-colors hover:bg-[#3ee07a]"
      >
        <Share2 className="size-4" /> Share on WhatsApp
      </a>
      <button type="button" data-testid={`${testId}-copy`} onClick={copy} aria-label="Copy ride link" className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:border-slate-500">
        <Link2 className="size-4" /> Copy
      </button>
    </div>
  );
}
