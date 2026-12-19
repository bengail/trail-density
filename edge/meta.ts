// Cloudflare Pages Functions helpers: runner, head-to-head and compare pages are one static HTML file each,
// filled in the browser from the URL (?a=, ?a=&b=, ?c=). Link previews and search engines don't run that
// script, so these handlers rewrite the <head> of the static page for the runners or races in the URL:
// title, description, preview image, canonical URL, hreflang, structured data. The page body is unchanged.
// They only parse small JSON files and stream the HTML, to stay well within the free plan's CPU limit.

import { athleteFile } from "../site/src/lib/shard";

type Lang = "fr" | "en";
type Kind = "runner" | "duel" | "compare";
interface Ctx { request: Request; next: () => Promise<Response>; env: { ASSETS: { fetch: (u: URL | string) => Promise<Response> } } }
interface Result { race: string; year: number; name: string; rank: number | null; time_s: number | null; itra: number | null; utmb: number | null }
interface Athlete { id: string; name: string; gender: "F" | "M"; nat: string | null; results: Result[] }

const SITE = "https://trail-density.pages.dev";
const ID = /^[a-z0-9-]{1,100}$/;
// Same threshold as RUNNER_IMAGE_MIN_TOP10 in site/src/lib/og.ts.
const RUNNER_IMAGE_MIN_TOP10 = 2;
const PATHS: Record<Kind, Record<Lang, string>> = {
  runner: { fr: "/fr/coureur/", en: "/en/runner/" },
  duel: { fr: "/fr/duel/", en: "/en/head-to-head/" },
  compare: { fr: "/fr/comparer/", en: "/en/compare/" },
};

interface Stats { starts: number; wins: number; podiums: number; top10: number; best: { scale: string; score: number; race: string; year: number } | null }

const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const andList = (names: string[], and: string) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
const TEXT = {
  fr: {
    runner: "Coureur", runnerF: "Coureuse", duel: "Duel", compare: "Comparer",
    runnerDesc: (a: Athlete, st: Stats) =>
      `${a.name}${a.nat ? ` (${a.nat})` : ""} : ${plural(st.starts, "course")} du carnet Trail Density, ${plural(st.wins, "victoire")}, ${plural(st.podiums, "podium")}, ${st.top10} top 10.` +
      (st.best ? ` Meilleur score ${st.best.scale} : ${st.best.score} (${st.best.race} ${st.best.year}).` : ""),
    duelDesc: (a: string, b: string, wa: number, wb: number, n: number) => n
      ? `${a} ${wa} – ${wb} ${b} sur ${plural(n, "course")} en commun : places, temps et écarts, édition par édition.`
      : `${a} et ${b} n'ont aucune course en commun dans le carnet.`,
    compareDesc: (names: string[]) => `Niveau du plateau (RCI10) comparé : ${andList(names, "et")}, à leur dernière édition et dans le temps.`,
  },
  en: {
    runner: "Runner", runnerF: "Runner", duel: "Head-to-head", compare: "Compare",
    runnerDesc: (a: Athlete, st: Stats) =>
      `${a.name}${a.nat ? ` (${a.nat})` : ""}: ${plural(st.starts, "race")} in the Trail Density notebook, ${plural(st.wins, "win")}, ${plural(st.podiums, "podium")}, ${st.top10} top 10s.` +
      (st.best ? ` Best ${st.best.scale} score: ${st.best.score} (${st.best.race} ${st.best.year}).` : ""),
    duelDesc: (a: string, b: string, wa: number, wb: number, n: number) => n
      ? `${a} ${wa}–${wb} ${b} over ${plural(n, "shared race")}: places, times and gaps, edition by edition.`
      : `${a} and ${b} never ran the same notebook race.`,
    compareDesc: (names: string[]) => `Field strength (RCI10) compared: ${andList(names, "and")}, at their latest edition and over time.`,
  },
};

function stats(a: Athlete): Stats {
  const ranked = a.results.filter(r => r.rank != null);
  const scale = a.results.filter(r => r.utmb != null).length > a.results.filter(r => r.itra != null).length * 1.5 ? "utmb" : "itra";
  const b = a.results.filter(r => r[scale] != null).sort((x, y) => y[scale]! - x[scale]! || y.year - x.year)[0];
  return {
    starts: a.results.length, wins: ranked.filter(r => r.rank === 1).length,
    podiums: ranked.filter(r => r.rank! <= 3).length, top10: ranked.filter(r => r.rank! <= 10).length,
    best: b ? { scale: scale.toUpperCase(), score: Math.round(b[scale]!), race: b.name, year: b.year } : null,
  };
}

// Same rule as the site: same gender, the better place; otherwise the faster time.
function tally(a: Athlete, b: Athlete) {
  const mine = new Map(a.results.map(r => [`${r.race}|${r.year}`, r]));
  let n = 0, wa = 0, wb = 0;
  for (const rb of b.results) {
    const ra = mine.get(`${rb.race}|${rb.year}`);
    if (!ra) continue;
    n++;
    if (a.gender === b.gender && ra.rank != null && rb.rank != null && ra.rank !== rb.rank) { if (ra.rank < rb.rank) wa++; else wb++; }
    else if (ra.time_s != null && rb.time_s != null && ra.time_s !== rb.time_s) { if (ra.time_s < rb.time_s) wa++; else wb++; }
  }
  return { n, wa, wb };
}

interface Head { title: string; description: string; image: string; query: string; jsonLd?: object }

function rewrite(res: Response, lang: Lang, kind: Kind, head: Head) {
  const url = (l: Lang) => `${SITE}${PATHS[kind][l]}?${head.query}`;
  const other: Lang = lang === "fr" ? "en" : "fr";
  const set = (attr: string, value: string) => ({ element: (e: Element) => { e.setAttribute(attr, value); } });
  let out = new HTMLRewriter()
    .on("head > title", { element: e => { e.setInnerContent(head.title); } })
    .on('meta[name="description"]', set("content", head.description))
    .on('meta[property="og:title"]', set("content", head.title))
    .on('meta[property="og:description"]', set("content", head.description))
    .on('meta[property="og:image"]', set("content", `${SITE}${head.image}`))
    .on('meta[property="og:url"]', set("content", url(lang)))
    .on('link[rel="canonical"]', set("href", url(lang)))
    .on('link[hreflang="fr"]', set("href", url("fr")))
    .on('link[hreflang="en"]', set("href", url("en")))
    .on('link[hreflang="x-default"]', set("href", url("en")))
    .on(`a.lang[hreflang="${other}"]`, set("href", `${PATHS[kind][other]}?${head.query}`));
  if (head.jsonLd) {
    const json = JSON.stringify(head.jsonLd).replace(/</g, "\\u003c");
    out = out.on("head", { element: e => { e.append(`<script type="application/ld+json">${json}</script>`, { html: true }); } });
  }
  return out.transform(res);
}

async function getJson<T>(ctx: Ctx, path: string): Promise<T | null> {
  const r = await ctx.env.ASSETS.fetch(new URL(path, ctx.request.url));
  return r.ok ? (r.json() as Promise<T>) : null;
}

async function getAthlete(ctx: Ctx, id: string) {
  return (await getJson<Record<string, Athlete>>(ctx, `/data/${athleteFile(id)}`))?.[id] ?? null;
}

export function handler(lang: Lang, kind: Kind) {
  return async (ctx: Ctx) => {
    const res = await ctx.next();
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return res;
    const q = new URL(ctx.request.url).searchParams;
    const s = TEXT[lang];
    try {
      if (kind === "runner") {
        const id = q.get("a") ?? "";
        if (!ID.test(id)) return res;
        const a = await getAthlete(ctx, id);
        if (!a) return res;
        const st = stats(a);
        return rewrite(res, lang, kind, {
          title: `${a.name} — ${a.gender === "F" ? s.runnerF : s.runner} · Trail Density`,
          description: s.runnerDesc(a, st),
          image: st.top10 >= RUNNER_IMAGE_MIN_TOP10 ? `/og/runner/${id}.png` : `/og/${lang}/runner.png`,
          query: `a=${id}`,
          jsonLd: {
            "@context": "https://schema.org", "@type": "Person", name: a.name, url: `${SITE}${PATHS.runner[lang]}?a=${id}`,
            ...(a.nat ? { nationality: { "@type": "Country", name: a.nat } } : {}),
          },
        });
      }
      if (kind === "duel") {
        const ia = q.get("a") ?? "", ib = q.get("b") ?? "";
        if (!ID.test(ia) || !ID.test(ib) || ia === ib) return res;
        const [a, b] = await Promise.all([getAthlete(ctx, ia), getAthlete(ctx, ib)]);
        if (!a || !b) return res;
        const t = tally(a, b);
        return rewrite(res, lang, kind, {
          title: `${a.name} vs ${b.name} — ${s.duel} · Trail Density`,
          description: s.duelDesc(a.name, b.name, t.wa, t.wb, t.n),
          image: `/og/${lang}/duel.png`,
          query: `a=${ia}&b=${ib}`,
        });
      }
      const ids = (q.get("c") ?? "").split(",").filter(x => ID.test(x)).slice(0, 4);
      if (ids.length < 2) return res;
      const names = await getJson<Record<string, string>>(ctx, "/data/race-names.json");
      const known = ids.filter(id => names?.[id]);
      if (!names || known.length < 2) return res;
      const list = known.map(id => names[id]);
      return rewrite(res, lang, kind, {
        title: `${list.join(" vs ")} — ${s.compare} · Trail Density`,
        description: s.compareDesc(list),
        image: `/og/${lang}/compare.png`,
        query: `c=${known.join(",")}`,
      });
    } catch {
      return res;   // a preview must never break the page
    }
  };
}
