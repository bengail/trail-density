// Link-preview images: /og/<lang>/<race id>.png, /og/<lang>/site.png for most other pages,
// /og/<lang>/{compare,duel,runner}.png for pages whose content comes from the URL.
// Runner images, shared by both languages, are under /og/runner/ (see ../runner/[id].png.ts).
import type { APIRoute } from "astro";
import { loadIndex, loadRace } from "../../../lib/data";
import { raceImage, siteImage, pageImage } from "../../../lib/og";
import { LANGS, type Lang } from "../../../lib/i18n";

const PAGES = ["compare", "duel", "runner"] as const;

export function getStaticPaths() {
  const ids = ["site", ...PAGES, ...loadIndex().races.map(r => r.id)];
  return LANGS.flatMap(lang => ids.map(id => ({ params: { lang, id } })));
}

export const GET: APIRoute = ({ params }) => {
  const lang = params.lang as Lang, id = params.id!;
  const png = id === "site" ? siteImage(lang, loadIndex().races)
    : (PAGES as readonly string[]).includes(id) ? pageImage(lang, id as typeof PAGES[number])
    : raceImage(lang, loadRace(id));
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};
