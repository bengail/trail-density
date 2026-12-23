// Every page in both languages, each with its translation (hreflang): fixed pages, races, and runner pages
// (client-rendered from ?a=; the Pages Function in functions/ gives each its own title and canonical URL).
// Each runner URL a crawler visits is a Pages Function call, and the free plan allows 100,000 a day for the
// whole account: only runners with RUNNER_IMAGE_MIN_TOP10 top 10s or more are listed (about a third of them).
import type { APIRoute } from "astro";
import { loadAthletes, loadIndex } from "../lib/data";
import { athletePath, comparePath, duelPath, mePath, methodPath, canadaPath, racePath, rankingsPath, recordsPath, seasonPath, type Lang } from "../lib/i18n";
import { reviewSeasons } from "../lib/season";
import { RUNNER_IMAGE_MIN_TOP10 } from "../lib/og";

type Pair = Record<Lang, string>;
const both = (f: (lang: Lang) => string): Pair => ({ fr: f("fr"), en: f("en") });
const xml = (x: string) => x.replace(/&/g, "&amp;");

export const GET: APIRoute = ({ site }) => {
  const index = loadIndex();
  const pages: Pair[] = [
    { fr: "/fr/", en: "/en/" }, both(rankingsPath), both(l => comparePath(l)), both(l => athletePath(l)), both(l => duelPath(l)),
    both(recordsPath), both(canadaPath), both(mePath), both(methodPath), both(l => seasonPath(l)),
    ...reviewSeasons(index.races).map(y => both(l => seasonPath(l, y))),
    ...index.races.map(r => both(l => racePath(l, r.id))),
    ...loadAthletes().filter(a => a[5] >= RUNNER_IMAGE_MIN_TOP10).map(a => both(l => athletePath(l, a[0]))),
  ];
  const abs = (p: string) => xml(new URL(p, site).href);
  const lastmod = index.generated_at ? `<lastmod>${index.generated_at.slice(0, 10)}</lastmod>` : "";
  const urls = pages.flatMap(p => (["fr", "en"] as const).map(lang => `<url><loc>${abs(p[lang])}</loc>${lastmod}` +
    `<xhtml:link rel="alternate" hreflang="fr" href="${abs(p.fr)}"/><xhtml:link rel="alternate" hreflang="en" href="${abs(p.en)}"/></url>`));
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml" } });
};
