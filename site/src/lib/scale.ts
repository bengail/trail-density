// The index scale (ITRA or UTMB) the whole site shows, chosen in the header and kept across pages.
// Base.astro sets <html data-scale> before the page paints: from ?scale= first (a shared link opens as seen, and the
// choice is kept), then from localStorage, else the default. Pages built at compile time hold both versions
// (data-only="itra" / "utmb", hidden by global.css); pages that render in the browser listen to onScaleChange.
import type { Scale } from "./types";

export const DEFAULT_SCALE: Scale = "utmb";
export const SCALE_KEY = "td-scale";

export const currentScale = (): Scale => (document.documentElement.dataset.scale === "itra" ? "itra" : "utmb");

export function setScale(scale: Scale) {
  document.documentElement.dataset.scale = scale;
  try { localStorage.setItem(SCALE_KEY, scale); } catch { /* private mode: the choice lasts for the page */ }
  const url = new URL(location.href);
  if (scale === DEFAULT_SCALE) url.searchParams.delete("scale"); else url.searchParams.set("scale", scale);
  history.replaceState(history.state, "", url);
  document.querySelectorAll<HTMLButtonElement>("[data-scale-set]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.scaleSet === scale)));
  window.dispatchEvent(new CustomEvent<Scale>("scalechange", { detail: scale }));
}

export const onScaleChange = (fn: (scale: Scale) => void) =>
  window.addEventListener("scalechange", e => fn((e as CustomEvent<Scale>).detail));

// For pages that rebuild their query string: keeps ?scale= when it is not the default.
export function withScale(q: URLSearchParams) {
  if (currentScale() !== DEFAULT_SCALE) q.set("scale", currentScale());
  return q;
}
