import { toast } from "sonner";
import { Share2, Siren } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";

/** Call 112, or send family a link that follows this trip. */
export default function SafetyButtons({ connectionId }: { connectionId: string }) {
  const share = async () => {
    try {
      const { token } = await apiPost<{ token: string }>(`/connections/${connectionId}/share`);
      const url = `${window.location.origin}/track/${token}`;
      if (navigator.share) await navigator.share({ title: "Follow my trip", url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied — send it to your family");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error(errorMessage(e, "Could not share your trip"));
    }
  };
  return (
    <section data-testid="safety-buttons" className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <a href="tel:112" data-testid="sos-button" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-rose-600 font-bold text-white hover:bg-rose-500">
          <Siren className="size-5" /> SOS 112
        </a>
        <Button type="button" data-testid="share-trip-button" variant="outline" onClick={share} className="h-12 border-slate-700">
          <Share2 className="size-4" /> Share my trip
        </Button>
      </div>
      <p className="text-center text-xs text-slate-400">So family can see you move, also turn on “Share my live location” below.</p>
    </section>
  );
}
