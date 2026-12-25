/** Links that open a UPI app with the person, their UPI ID and the amount filled in. */

export interface PayTo {
  name: string;
  upi_id: string | null;
  amount: number | null;
}

const APPS = [
  { id: "phonepe", label: "PhonePe", ios: "phonepe://pay", android: "com.phonepe.app" },
  { id: "gpay", label: "Google Pay", ios: "gpay://upi/pay", android: "com.google.android.apps.nbu.paisa.user" },
  { id: "paytm", label: "Paytm", ios: "paytmmp://pay", android: "net.one97.paytm" },
];

/** iPhone has no "choose an app" list for UPI, so there each app needs its own link. A computer gets none. */
export function upiLinks(to: PayTo, note: string, ua = navigator.userAgent): { id: string; label: string; href: string }[] {
  if (!to.upi_id) return [];
  const q = Object.entries({ pa: to.upi_id, pn: to.name, ...(to.amount ? { am: to.amount.toFixed(2) } : {}), cu: "INR", tn: note })
    // The @ stays as it is: some UPI apps do not read %40.
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace("%40", "@")}`)
    .join("&");
  if (/iPhone|iPad|iPod/.test(ua)) return APPS.map((a) => ({ id: a.id, label: a.label, href: `${a.ios}?${q}` }));
  if (/Android/.test(ua))
    return [...APPS.map((a) => ({ id: a.id, label: a.label, href: `intent://pay?${q}#Intent;scheme=upi;package=${a.android};end` })), { id: "other", label: "Other UPI app", href: `upi://pay?${q}` }];
  return [];
}
