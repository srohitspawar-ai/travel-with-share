/** The portal's building blocks. Colours come from theme.css, never from a page. */
import type { ComponentProps, ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const FIELD = "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-60";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-xl border border-border bg-card shadow-(--lift)", className)} {...props} />;
}

export function CardHead({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div><h2 className="font-heading text-base font-bold text-foreground">{title}</h2>{text && <p className="text-sm text-muted-foreground">{text}</p>}</div>
      {children}
    </div>
  );
}

export function PageHead({ title, text, crumbs = [], children }: { title: string; text?: string; crumbs?: { to: string; label: string }[]; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {crumbs.length > 0 && (
          <nav aria-label="Where you are" className="mb-1 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {crumbs.map((c) => <span key={c.to} className="flex items-center gap-1"><Link to={c.to} className="rounded py-1 hover:text-foreground hover:underline">{c.label}</Link><ChevronRight className="size-3.5" /></span>)}
            <span aria-current="page">{title}</span>
          </nav>
        )}
        <h1 className="font-heading text-2xl font-extrabold tracking-tight break-words text-foreground">{title}</h1>
        {text && <p className="mt-0.5 text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function Stat({ to, icon: Icon, title, n, text, tone = "text-primary", testId }: { to?: string; icon: LucideIcon; title: string; n: number; text: string; tone?: string; testId?: string }) {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Icon className={cn("size-5", tone)} /> {title}</span>
      <b className="mt-2 block font-heading text-3xl font-extrabold text-foreground">{n.toLocaleString("en-IN")}</b>
      <span className="block text-sm text-muted-foreground">{text}</span>
    </>
  );
  const box = "block rounded-xl border border-border bg-card p-4 shadow-(--lift)";
  return to ? <Link to={to} data-testid={testId} className={cn(box, "transition-colors hover:border-primary")}>{body}</Link> : <div data-testid={testId} className={box}>{body}</div>;
}

const TONES = { good: "bg-(--good)/12 text-(--good)", warn: "bg-(--warn)/12 text-(--warn)", bad: "bg-(--bad)/12 text-(--bad)", plain: "bg-muted text-muted-foreground", blue: "bg-accent text-accent-foreground" };
export function Badge({ tone = "plain", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-semibold", TONES[tone])}>{children}</span>;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letters = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground", className)}>{letters}</span>;
}

export const Loading = () => <div aria-label="Loading" className="space-y-3"><div className="h-20 animate-pulse rounded-xl bg-muted" /><div className="h-48 animate-pulse rounded-xl bg-muted" /></div>;
export function Failed({ text = "Could not load this. Check your internet.", again }: { text?: string; again?: () => void }) {
  return <Card role="alert" className="space-y-3 p-5"><p className="text-foreground">{text}</p>{again && <Button onClick={again} className="h-10 px-4">Try again</Button>}</Card>;
}
export const Empty = ({ title, text }: { title: string; text?: string }) => <div className="px-5 py-10 text-center"><p className="font-semibold text-foreground">{title}</p>{text && <p className="text-sm text-muted-foreground">{text}</p>}</div>;

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="block text-sm font-semibold text-foreground">{label}</span>{children}{help && <span className="block text-sm text-muted-foreground">{help}</span>}</label>;
}

export function Tabs({ items, label }: { items: { to: string; label: string; end?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border">
      {items.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cn("flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap", isActive ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{t.label}</NavLink>)}
    </nav>
  );
}

/** A window for a form, or for "are you sure". */
export function Modal({ open, onClose, title, text, children, footer }: { open: boolean; onClose: () => void; title: string; text?: string; children?: ReactNode; footer: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90svh] overflow-y-auto bg-popover text-popover-foreground sm:max-w-md">
        <DialogHeader><DialogTitle className="font-heading text-lg font-bold">{title}</DialogTitle>{text && <DialogDescription className="text-muted-foreground">{text}</DialogDescription>}</DialogHeader>
        {children}
        {footer && <DialogFooter className="gap-2 border-border bg-transparent">{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

export function Confirm({ open, title, text, yes, danger, busy, onYes, onClose, children }: { open: boolean; title: string; text?: string; yes: string; danger?: boolean; busy?: boolean; onYes: () => void; onClose: () => void; children?: ReactNode }) {
  return (
    <Modal open={open} onClose={onClose} title={title} text={text} footer={
      <><Button variant="outline" onClick={onClose} className="h-10 px-4">Go back</Button>
        <Button data-testid="confirm-yes" disabled={busy} onClick={onYes} className={cn("h-10 px-4 text-white", danger && "bg-red-600 hover:bg-red-700")}>{yes}</Button></>}>{children}</Modal>
  );
}

/** One measure, one colour, the value beside every bar. */
export function Bars({ rows, label }: { rows: { name: string; value: number }[]; label: string }) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${r.value}`} className="grid grid-cols-[minmax(6rem,10rem)_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">{r.name}</span>
          <span className="h-3"><span className="block h-full rounded-r bg-(--chart)" style={{ width: `${(r.value / most) * 100}%`, minWidth: r.value ? 4 : 0 }} /></span>
          <b className="text-right text-foreground tabular-nums">{r.value}</b>
        </li>
      ))}
    </ul>
  );
}

export function Columns({ rows, label }: { rows: { name: string; value: number }[]; label: string }) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="flex h-44 items-end gap-3 border-b border-border">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${r.value}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
          <b className="text-sm text-foreground tabular-nums">{r.value}</b>
          <span className="w-full max-w-6 rounded-t bg-(--chart)" style={{ height: `${(r.value / most) * 70}%`, minHeight: r.value ? 4 : 0 }} />
          <span className="-mb-6 text-sm text-muted-foreground">{r.name}</span>
        </li>
      ))}
    </ul>
  );
}
