import AlertsToggle from "@/components/AlertsToggle";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, GitFork, Handshake, IndianRupee, Inbox, MessageCircle, Radio, XCircle, Phone } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { NotificationKind, NotificationList } from "@/lib/types";

const ICONS: Record<NotificationKind, typeof Bell> = {
  match: GitFork,
  request: Inbox,
  accepted: Handshake,
  declined: XCircle,
  fare: IndianRupee,
  confirmed: Handshake,
  cancelled: XCircle,
  message: MessageCircle,
  broadcast: Radio,
  contact: Phone,
  completed: CheckCheck,
};

function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export default function NotificationBell() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiGet<NotificationList>("/notifications"),
    refetchInterval: 15_000,
  });
  const markOne = useMutation({
    mutationFn: (id: string) => apiPost<NotificationList>(`/notifications/${id}/read`),
    onSuccess: (d) => qc.setQueryData(["notifications"], d),
  });
  const markAll = useMutation({
    mutationFn: () => apiPost<NotificationList>("/notifications/read-all"),
    onSuccess: (d) => qc.setQueryData(["notifications"], d),
  });

  const unread = q.isError ? 0 : (q.data?.unread ?? 0);
  return (
    <Popover>
      <PopoverTrigger
        data-testid="notifications-bell"
        aria-label={`Alerts${unread ? `, ${unread} unread` : ""}`}
        className="relative rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span data-testid="notifications-unread-count" className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] leading-4 font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] border-slate-800 bg-popover p-0">
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
          <p className="font-heading text-sm font-bold text-foreground">Alerts</p>
          {unread > 0 && (
            <button type="button" data-testid="notifications-mark-all-read" onClick={() => markAll.mutate()} className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300">
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          )}
        </div>
        <AlertsToggle />
        <ul data-testid="notifications-list" className="max-h-96 overflow-y-auto">
          {q.data?.items.length === 0 && <li className="p-4 text-center text-sm text-slate-400">No new alerts.</li>}
          {q.isError && <li className="p-4 text-center text-sm text-slate-400">Alerts are unavailable right now.</li>}
          {q.data?.items.map((n) => {
            const Icon = ICONS[n.kind] ?? Bell;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  data-testid={`notification-item-${n.id}`}
                  onClick={() => {
                    if (!n.read) markOne.mutate(n.id);
                    navigate(n.link);
                  }}
                  className={cn("flex w-full gap-3 border-b border-slate-800/70 px-3 py-2.5 text-left transition-colors hover:bg-slate-800/60", !n.read && "bg-sky-500/5")}
                >
                  <Icon className={cn("mt-0.5 size-4 shrink-0", n.read ? "text-slate-500" : "text-sky-400")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", n.read ? "text-slate-300" : "font-semibold text-foreground")}>{n.title}</span>
                    <span className="line-clamp-2 block text-xs text-slate-400">{n.body}</span>
                    <span className="block text-[10px] text-slate-500">{timeAgo(n.created_at)}</span>
                  </span>
                  {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-sky-400" />}
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
