import { useSyncExternalStore } from "react";

export type ScreenColour = "dark" | "bright";
const KEY = "screen-colour"; // index.html reads the same key before the first picture, so nothing flashes
const listeners = new Set<() => void>();
let chosen: ScreenColour = read();

/** Private windows may refuse storage: the choice then lasts for the visit. */
function read(): ScreenColour {
  try {
    return localStorage.getItem(KEY) === "bright" ? "bright" : "dark";
  } catch {
    return "dark";
  }
}

/** Puts the chosen colours on the page. The company portal sets its own and calls this when it closes. */
export function showScreenColour(): void {
  const root = document.documentElement;
  root.classList.toggle("bright", chosen === "bright");
  if (!root.classList.contains("portal")) root.classList.toggle("dark", chosen === "dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", chosen === "bright" ? "#FFFFFF" : "#090D14");
}

export function setScreenColour(next: ScreenColour): void {
  chosen = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // kept for this visit
  }
  showScreenColour();
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useScreenColour = () => useSyncExternalStore(subscribe, () => chosen);

// Changed in another tab.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    chosen = read();
    showScreenColour();
    listeners.forEach((tell) => tell());
  });
