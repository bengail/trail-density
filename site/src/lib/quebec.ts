// The Québec page: one season of Québec races on one scale (ITRA or UTMB), how the level moved, and what rose or fell.
// Shared by the build and the browser (scale toggle). Sentences are built from the figures so they stay true on both scales.
import { racePath, fmtNum, fmtDelta, type Lang } from "./i18n";
import { rank, rankingList, onScale, esc } from "./rankings";
import { seriesChart } from "./charts";
import { STABLE_RCI, trend } from "./verdict";
import type { Gender, RaceSummary, Scale } from "./types";

const FIRST_TREND_YEAR = 2018;       // fewer than 5 Québec races a year before that
const MIN_YEAR_RACES = 5;            // a year needs this many races with an RCI10 to get a point on the chart
const BASE_FROM = 2021;              // "since" year for the paired comparison and the movers: the first full season after 2020
const MIN_BASE_RACES = 12;
const MOVERS_UP = 5, MOVERS_DOWN = 3;

type Level = "world" | "elite" | "strong" | "regional";
const level = (v: number): Level => v >= 900 ? "world" : v >= 850 ? "elite" : v >= 750 ? "strong" : "regional";

const TEXT = {
  fr: {
    best_title: (y: number) => `Le plateau le plus relevé de ${y}`,
    level: { world: "Niveau mondial", elite: "Élite internationale", strong: "Plateau fort", regional: "Plateau régional" },
    record: "record québécois",
    record_prev: (v: string, name: string, y: number) => `Le précédent record québécois : ${v} (${name}, ${y}).`,
    season_title: (y: number) => `Les courses du Québec en ${y}`,
    season_sub: (n: number) => `${n} courses classées par RCI10. À droite, l'écart avec l'édition précédente.`,
    trend_title: "Le niveau monte-t-il ?",
    trend_sub: (n: number) => `RCI10 médian des courses québécoises, année par année (au moins ${n} courses par point).`,
    trend_chart: "RCI10 médian des courses du Québec par année",
    women: "Femmes", men: "Hommes",
    verb: { up: "gagné", down: "perdu" },
    paired: (n: number, base: number, season: number) => `Sur les ${n} courses courues en ${base} et en ${season}, `,
    paired_g: (g: Gender, d: number, verb: string) => `${g === "F" ? "chez les femmes" : "chez les hommes"}, le RCI10 a ${verb} ${fmtNum("fr", Math.abs(d))} points en médiane`,
    paired_flat: (g: Gender) => `${g === "F" ? "chez les femmes" : "chez les hommes"}, le niveau est stable`,
    flat_note: `Sous ${STABLE_RCI} points, on parle de stabilité : les index ne sont pas assez précis pour aller plus loin.`,
    median_caveat: "La médiane de chaque année dépend aussi des courses présentes : la comparaison course par course est plus fiable.",
    movers_title: (base: number) => `Ce qui a bougé depuis ${base}`,
    movers_sub: (base: number) => `Écart entre la première édition depuis ${base} et la dernière, pour les courses qui en ont au moins trois.`,
    up: "En hausse", down: "En baisse",
    notes_title: "À savoir",
    notes: [
      "Le carnet ne contient pas toutes les courses du Québec : seulement celles dont le top 10 atteint un RCI10 de 650 environ, avec quelques exceptions.",
      "Boréalys Mont-Tremblant et le 30 km Golden Trail Series du QMT en sont à leur première édition : on ne peut pas encore dire s'ils resteront aussi relevés.",
      "L'index des femmes est ramené à l'échelle des hommes (formules Enduraw). Au Québec, le RCI10 des femmes dépasse souvent celui des hommes : la conversion y est pour quelque chose, alors l'écart entre les deux se lit avec prudence.",
      "Les index ITRA et UTMB n'ont pas la même échelle : la page n'en utilise qu'un à la fois. Certaines éditions n'existent que sur l'un des deux.",
    ],
    empty: "Pas assez de courses sur cet index.",
  },
  en: {
    best_title: (y: number) => `The strongest field of ${y}`,
    level: { world: "World-class", elite: "Elite international", strong: "Strong field", regional: "Regional field" },
    record: "Québec record",
    record_prev: (v: string, name: string, y: number) => `The previous Québec record: ${v} (${name}, ${y}).`,
    season_title: (y: number) => `Québec races in ${y}`,
    season_sub: (n: number) => `${n} races ranked by RCI10. On the right, the change from the previous edition.`,
    trend_title: "Is the level rising?",
    trend_sub: (n: number) => `Median RCI10 of Québec races, year by year (at least ${n} races per point).`,
    trend_chart: "Median RCI10 of Québec races per year",
    women: "Women", men: "Men",
    verb: { up: "gained", down: "lost" },
    paired: (n: number, base: number, season: number) => `Across the ${n} races held in both ${base} and ${season}, `,
    paired_g: (g: Gender, d: number, verb: string) => `${g === "F" ? "women's" : "men's"} RCI10 ${verb} ${fmtNum("en", Math.abs(d))} points (median)`,
    paired_flat: (g: Gender) => `the ${g === "F" ? "women's" : "men's"} level held steady`,
    flat_note: `Under ${STABLE_RCI} points we call it stable: the indexes are not precise enough to say more.`,
    median_caveat: "Each year's median also depends on which races were held: the race-by-race comparison is more reliable.",
    movers_title: (base: number) => `What moved since ${base}`,
    movers_sub: (base: number) => `Change between the first edition since ${base} and the latest, for races with at least three.`,
    up: "Rising", down: "Falling",
    notes_title: "Good to know",
    notes: [
      "The notebook does not hold every Québec race: only those whose top 10 reaches an RCI10 of about 650, with a few exceptions.",
      "Boréalys Mont-Tremblant and QMT's 30 km Golden Trail Series race are first editions: too early to tell whether they will stay this strong.",
      "Women's index is mapped onto the men's scale (Enduraw formulas). In Québec, the women's RCI10 is often higher than the men's: the mapping plays a part, so read the gap between the two with care.",
      "ITRA and UTMB indexes are not on the same scale, so the page uses one at a time. Some editions exist on only one of them.",
    ],
    empty: "Not enough races on this index.",
  },
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// [year, rci10] on this scale, oldest first.
function history(race: RaceSummary, scale: Scale, g: Gender): [number, number][] {
  return race.editions
    .map(e => [e.year, onScale(e, scale, g)?.rci10] as [number, number | null | undefined])
    .filter((p): p is [number, number] => p[1] != null)
    .sort((a, b) => a[0] - b[0]);
}

export const isQuebec = (r: RaceSummary) => r.region === "QC";

export function quebecSeason(races: RaceSummary[], scale: Scale) {
  const years = races.filter(isQuebec).flatMap(r => (["F", "M"] as const).flatMap(g => history(r, scale, g).map(p => p[0])));
  return Math.max(...years);
}

function best(lang: Lang, qc: RaceSummary[], scale: Scale, season: number, g: Gender) {
  const s = TEXT[lang];
  const all = qc.flatMap(race => history(race, scale, g).map(([year, v]) => ({ race, year, v })));
  const top = all.filter(x => x.year === season).sort((a, b) => b.v - a.v)[0];
  if (!top) return "";
  const before = all.filter(x => x.year < season).sort((a, b) => b.v - a.v)[0];
  const isRecord = !before || top.v > before.v;
  return `<div class="kpi ${g.toLowerCase()}">
    <p class="kpi-label">${g === "F" ? s.women : s.men}<span class="muted"> · RCI10 ${season}</span></p>
    <p class="kpi-value num">${fmtNum(lang, top.v, 1)}</p>
    <p class="kpi-race"><a href="${racePath(lang, top.race.id)}">${esc(top.race.name)}</a></p>
    <p class="kpi-ctx muted">${s.level[level(top.v)]}${isRecord ? ` · <strong>${s.record}</strong>` : ""}</p>
    ${isRecord && before ? `<p class="kpi-prev muted">${s.record_prev(fmtNum(lang, before.v, 1), esc(before.race.name), before.year)}</p>` : ""}
  </div>`;
}

function trendSection(lang: Lang, qc: RaceSummary[], scale: Scale, season: number) {
  const s = TEXT[lang];
  const pts = { F: [] as [number, number][], M: [] as [number, number][] };
  for (let y = FIRST_TREND_YEAR; y <= season; y++) {
    for (const g of ["F", "M"] as const) {
      const vals = qc.flatMap(r => history(r, scale, g).filter(p => p[0] === y).map(p => p[1]));
      if (vals.length >= MIN_YEAR_RACES) pts[g].push([y, Math.round(median(vals))]);
    }
  }
  const chart = seriesChart([
    { label: s.women, cls: "f", pts: pts.F },
    { label: s.men, cls: "m", pts: pts.M },
  ], { name: s.trend_chart, fmt: v => fmtNum(lang, v), yStep: 25, narrow: true });

  // Same races at both ends: the first season from BASE_FROM with enough races, against the latest one.
  const count = (y: number) => qc.filter(r => (["F", "M"] as const).some(g => history(r, scale, g).some(p => p[0] === y))).length;
  let base = BASE_FROM;
  while (base < season && count(base) < MIN_BASE_RACES) base++;
  const paired = (["F", "M"] as const).map(g => {
    const ds = qc.flatMap(r => {
      const h = new Map(history(r, scale, g));
      return h.has(base) && h.has(season) ? [h.get(season)! - h.get(base)!] : [];
    });
    return { g, n: ds.length, d: ds.length ? median(ds) : null };
  });
  const n = Math.max(...paired.map(p => p.n));
  const clauses = paired.filter(p => p.d != null).map(p => {
    const tr = trend(p.d!);
    return tr === "flat" ? s.paired_flat(p.g) : s.paired_g(p.g, p.d!, s.verb[tr]);
  });
  const sentence = n && base < season ? `${s.paired(n, base, season)}${clauses.join(lang === "fr" ? ", et " : ", and ")}.` : "";

  return { base, html: `<section>
    <div class="section-head"><div><h2>${s.trend_title}</h2><p class="muted">${s.trend_sub(MIN_YEAR_RACES)}</p></div></div>
    <div class="card trend">
      ${sentence ? `<p class="takeaway">${sentence}</p>` : ""}
      ${chart ? `<div class="legend"><span class="key f">${s.women}</span><span class="key m">${s.men}</span></div>${chart}` : `<p class="muted">${s.empty}</p>`}
      <p class="muted small">${s.flat_note} ${s.median_caveat}</p>
    </div>
  </section>` };
}

function movers(lang: Lang, qc: RaceSummary[], scale: Scale, season: number, base: number) {
  const s = TEXT[lang];
  const list = (g: Gender) => qc.flatMap(race => {
    const h = history(race, scale, g).filter(p => p[0] >= base);
    if (h.length < 3 || h[h.length - 1][0] < season - 1) return [];
    const [first, last] = [h[0], h[h.length - 1]];
    return [{ race, first, last, d: last[1] - first[1] }];
  }).sort((a, b) => b.d - a.d);
  const row = (m: ReturnType<typeof list>[number], i: number) => `<li>
      <span class="pos num">${i + 1}</span>
      <a class="name" href="${racePath(lang, m.race.id)}"><span class="label">${esc(m.race.name)}<small class="meta">${m.first[0]} → ${m.last[0]} · ${fmtNum(lang, m.first[1])} → ${fmtNum(lang, m.last[1])}</small></span></a>
      <span class="value num">${fmtDelta(lang, m.d)}</span>
    </li>`;
  const card = (g: Gender) => {
    const all = list(g);
    const ups = all.filter(m => m.d >= STABLE_RCI).slice(0, MOVERS_UP);
    const downs = all.filter(m => m.d <= -STABLE_RCI).reverse().slice(0, MOVERS_DOWN);
    const ol = (items: typeof all) => `<ol class="ranking record ${g.toLowerCase()}">${items.map(row).join("")}</ol>`;
    return `<div class="card">
      <h3 class="g-title ${g.toLowerCase()}">${g === "F" ? s.women : s.men}</h3>
      ${ups.length ? `<p class="eyebrow mv">${s.up}</p>${ol(ups)}` : ""}
      ${downs.length ? `<p class="eyebrow mv">${s.down}</p>${ol(downs)}` : ""}
      ${!ups.length && !downs.length ? `<p class="muted">${s.empty}</p>` : ""}
    </div>`;
  };
  return `<section>
    <div class="section-head"><div><h2>${s.movers_title(base)}</h2><p class="muted">${s.movers_sub(base)}</p></div></div>
    <div class="pair">${card("F")}${card("M")}</div>
  </section>`;
}

export function quebecView(lang: Lang, races: RaceSummary[], scale: Scale = "itra") {
  const s = TEXT[lang];
  const qc = races.filter(isQuebec);
  const season = quebecSeason(races, scale);
  const lists = { F: rank(qc, "F", season, "all", scale), M: rank(qc, "M", season, "all", scale) };
  const n = new Set([...lists.F, ...lists.M].map(r => r.race.id)).size;
  const trendPart = trendSection(lang, qc, scale, season);
  return `
  <section>
    <div class="section-head"><h2>${s.best_title(season)}</h2></div>
    <div class="kpis">${best(lang, qc, scale, season, "F")}${best(lang, qc, scale, season, "M")}</div>
  </section>
  <section>
    <div class="section-head"><div><h2>${s.season_title(season)}</h2><p class="muted">${s.season_sub(n)}</p></div></div>
    <div class="pair">
      <div class="card"><h3 class="g-title f">${s.women}</h3>${rankingList(lang, lists.F, "F", { showYear: false })}</div>
      <div class="card"><h3 class="g-title m">${s.men}</h3>${rankingList(lang, lists.M, "M", { showYear: false })}</div>
    </div>
  </section>
  ${trendPart.html}
  ${movers(lang, qc, scale, season, trendPart.base)}
  <section class="notes">
    <h2>${s.notes_title}</h2>
    <ul>${s.notes.map(x => `<li>${x}</li>`).join("")}</ul>
  </section>`;
}
