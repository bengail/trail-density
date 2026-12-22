// Runner, head-to-head and compare pages change their URL in the browser without reloading. Keep in step what
// a share button, a link preview or the language switch reads: phones share the canonical URL, not the address bar.
import type { Lang } from "./i18n";
import { withScale } from "./scale";

// The address bar also keeps the index scale (?scale=itra) when it is not the default; the canonical link does not.
export function setUrl(lang: Lang, path: (l: Lang) => string, push = false) {
  const bar = new URL(path(lang), location.href);
  withScale(bar.searchParams);
  if (push) history.pushState(null, "", bar); else history.replaceState(null, "", bar);
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const abs = (p: string) => new URL(p, canonical?.href ?? location.href).href;
  const other: Lang = lang === "fr" ? "en" : "fr";
  canonical?.setAttribute("href", abs(path(lang)));
  document.querySelector('meta[property="og:url"]')?.setAttribute("content", abs(path(lang)));
  for (const l of ["fr", "en"] as Lang[]) document.querySelector(`link[rel="alternate"][hreflang="${l}"]`)?.setAttribute("href", abs(path(l)));
  document.querySelector('link[rel="alternate"][hreflang="x-default"]')?.setAttribute("href", abs(path("en")));
  document.querySelectorAll(`a.lang[hreflang="${other}"]`).forEach(a => a.setAttribute("href", path(other)));
}
