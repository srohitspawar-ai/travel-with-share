import { Link } from "react-router-dom";
import { Show } from "@clerk/react";
import { Car, ChevronRight, Clock, LifeBuoy, Package, Route as RouteIcon, Search, Truck, UserRound, type LucideIcon } from "lucide-react";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/utils";

const TASKS: { to: string; id: string; title: string; text: string; icon: LucideIcon; color: string }[] = [
  { to: "/find", id: "find", title: "Find a ride", text: "I want to travel", icon: Search, color: "bg-sky-500 text-white" },
  { to: "/broadcast", id: "publish", title: "Publish a ride", text: "I have a seat to share", icon: Car, color: "bg-emerald-500 text-white" },
  { to: "/goods", id: "send", title: "Send a parcel", text: "By truck or tempo", icon: Package, color: "bg-amber-500 text-slate-950" },
  { to: "/goods?tab=carry", id: "carry", title: "I have a truck", text: "I can carry parcels", icon: Truck, color: "bg-amber-500 text-slate-950" },
];

const MINE: { to: string; id: string; title: string; text: string; icon: LucideIcon }[] = [
  { to: "/now", id: "now", title: "Going on now", text: "Requests, active rides and parcels", icon: Clock },
  { to: "/my-rides", id: "my-rides", title: "My rides and parcels", text: "Active and past", icon: RouteIcon },
  { to: "/profile", id: "profile", title: "My profile", text: "Women-only rides, blocked people", icon: UserRound },
];

/** One short line: Home never grows, however much is going on. */
function NowText({ fallback }: { fallback: string }) {
  const { items, waiting } = useNow();
  if (waiting) return <span data-testid="home-now-waiting" className="block text-sm font-semibold text-amber-300">{waiting} waiting for your answer</span>;
  return <span className="block text-sm text-slate-400">{items.length ? `${items.length} active` : fallback}</span>;
}

/** The first page: everything the app does, one tap away. */
export default function Home() {
  return (
    <div className="space-y-6" data-testid="home-page">
      <section className="space-y-3">
        <h1 className="font-heading text-2xl font-extrabold text-white">What do you want to do?</h1>
        <div className="grid grid-cols-2 gap-3">
          {TASKS.map(({ to, id, title, text, icon: Icon, color }) => (
            <Link key={id} to={to} data-testid={`home-${id}`} className="flex min-h-40 flex-col justify-between gap-3 rounded-2xl border border-slate-700 bg-[#111827] p-4 transition-colors hover:border-slate-500">
              <span className={cn("flex size-14 items-center justify-center rounded-2xl", color)}><Icon className="size-8" /></span>
              <span>
                <span className="block font-heading text-lg leading-tight font-bold text-white">{title}</span>
                <span className="block text-sm text-slate-300">{text}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <Link to="/help" data-testid="home-help" className="flex min-h-20 items-center gap-4 rounded-2xl border-2 border-rose-500 bg-rose-500/10 px-4 py-3 transition-colors hover:bg-rose-500/20">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white"><LifeBuoy className="size-7" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-lg font-bold text-white">Help on the road</span>
          <span className="block text-sm text-slate-200">Breakdown, accident, petrol, hotel</span>
        </span>
        <ChevronRight className="size-6 shrink-0 text-slate-300" />
      </Link>
      <Show when="signed-in">
        <nav aria-label="My things" className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-[#111827]">
          {MINE.map(({ to, id, title, text, icon: Icon }) => (
            <Link key={id} to={to} data-testid={`home-${id}`} className="flex min-h-16 items-center gap-4 px-4 py-3">
              <Icon className="size-7 shrink-0 text-sky-400" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white">{title}</span>
                {id === "now" ? <NowText fallback={text} /> : <span className="block text-sm text-slate-400">{text}</span>}
              </span>
              <ChevronRight className="size-6 shrink-0 text-slate-400" />
            </Link>
          ))}
        </nav>
      </Show>
    </div>
  );
}
