// The Canada page: one season of Canadian races on one scale (ITRA or UTMB), one province or all, ranked by RCI 5, 10 or 20;
// the index by finishing place for the strongest fields, how the level moved, and what rose or fell.
// Shared by the build and the browser (filters). Sentences are built from the figures so they stay true whatever the filters.
import { racePath, athletePath, fmtNum, fmtDelta, type Lang } from "./i18n";
import { displayName } from "./names";
import { rank, onScale, esc, sparkline, type Row } from "./rankings";
import { seriesChart } from "./charts";
import { STABLE_RCI, trend } from "./verdict";
import type { Gender, Metric, Podiums, Race, RaceSummary, Scale } from "./types";
import { DEFAULT_SCALE } from "./scale";

const FIRST_TREND_YEAR = 2018;       // too few Canadian races a year before that
const MIN_YEAR_RACES = 5;            // a year needs this many races with a value to get a point on the chart
const MIN_SEASON_RACES = 5;          // the default season is the newest one with this many races
const BASE_FROM = 2021;              // "since" year for the paired comparison and the movers: the first full season after 2020
const MIN_BASE_RACES = 8;
const MOVERS_UP = 5, MOVERS_DOWN = 3;
export const CURVE_RACES = 4;        // races drawn on each "index by place" chart (colours .c1 … .c4)
const CURVE_PLACES = 20;
const LIST_LIMIT = 10;              // the ranked lists stop here; the table below has every race

export const METRICS: Metric[] = ["rci5", "rci10", "rci20"];
const N: Record<Metric, number> = { rci5: 5, rci10: 10, rci20: 20 };
const label = (m: Metric) => `RCI${N[m]}`;

// prov "all" or a region code; season null = default, "all" = every season (all-time), where `allTime` says whether
// each edition is a row ("editions": a strong race may appear several times) or only each race's best one ("best").
export type AllTime = "editions" | "best";
export interface CanadaState { scale: Scale; prov: string; metric: Metric; season: number | "all" | null; allTime: AllTime }
export const DEFAULT_STATE: CanadaState = { scale: DEFAULT_SCALE, prov: "all", metric: "rci10", season: null, allTime: "editions" };

// Provinces and territories (ISO 3166-2:CA suffixes). `in` is the French "au / en …" form, `of` the French "du / de la …" form.
const PROV: Record<string, { fr: string; en: string; in: string; of: string }> = {
  QC: { fr: "Québec", en: "Québec", in: "au Québec", of: "du Québec" },
  BC: { fr: "Colombie-Britannique", en: "British Columbia", in: "en Colombie-Britannique", of: "de la Colombie-Britannique" },
  AB: { fr: "Alberta", en: "Alberta", in: "en Alberta", of: "de l'Alberta" },
  ON: { fr: "Ontario", en: "Ontario", in: "en Ontario", of: "de l'Ontario" },
  MB: { fr: "Manitoba", en: "Manitoba", in: "au Manitoba", of: "du Manitoba" },
  SK: { fr: "Saskatchewan", en: "Saskatchewan", in: "en Saskatchewan", of: "de la Saskatchewan" },
  NB: { fr: "Nouveau-Brunswick", en: "New Brunswick", in: "au Nouveau-Brunswick", of: "du Nouveau-Brunswick" },
  NS: { fr: "Nouvelle-Écosse", en: "Nova Scotia", in: "en Nouvelle-Écosse", of: "de la Nouvelle-Écosse" },
  PE: { fr: "Île-du-Prince-Édouard", en: "Prince Edward Island", in: "à l'Île-du-Prince-Édouard", of: "de l'Île-du-Prince-Édouard" },
  NL: { fr: "Terre-Neuve-et-Labrador", en: "Newfoundland and Labrador", in: "à Terre-Neuve-et-Labrador", of: "de Terre-Neuve-et-Labrador" },
  YT: { fr: "Yukon", en: "Yukon", in: "au Yukon", of: "du Yukon" },
  NT: { fr: "Territoires du Nord-Ouest", en: "Northwest Territories", in: "dans les Territoires du Nord-Ouest", of: "des Territoires du Nord-Ouest" },
  NU: { fr: "Nunavut", en: "Nunavut", in: "au Nunavut", of: "du Nunavut" },
};
export const provName = (lang: Lang, code: string) => PROV[code]?.[lang] ?? code;

const TEXT = {
  fr: {
    best_title: (y: number, m: Metric) => `Le plateau le plus relevé de ${y}, en ${label(m)}`,
    level: { world: "Niveau mondial", elite: "Élite internationale", strong: "Plateau fort", regional: "Plateau régional" },
    record: (prov: string) => prov === "all" ? "record canadien" : `record ${PROV[prov]?.of ?? prov}`,
    record_prev: (prov: string, v: string, name: string, y: number) => `Le précédent ${prov === "all" ? "record canadien" : `record ${PROV[prov]?.of ?? prov}`} : ${v} (${name}, ${y}).`,
    season_title: (prov: string, y: number) => `Les courses ${prov === "all" ? "du Canada" : PROV[prov]?.of ?? prov} en ${y}`,
    best_title_all: (m: Metric) => `Les plateaux les plus relevés de tous les temps, en ${label(m)}`,
    record_year: (y: number) => `en ${y}`,
    all_title: (prov: string, mode: AllTime) => `${mode === "best" ? "Les courses" : "Les éditions"} ${prov === "all" ? "du Canada" : PROV[prov]?.of ?? prov}, toutes années confondues`,
    all_sub: (n: number, m: Metric, mode: AllTime) => `${mode === "best" ? `La meilleure édition de chaque course, classée par ${label(m)}` : `Chaque édition est classée à part par ${label(m)} : une course peut revenir plusieurs fois`}${n > LIST_LIMIT ? ` ; les ${LIST_LIMIT} premières ici, les ${n} dans le tableau plus bas.` : "."}`,
    all_table_sub: (mode: AllTime) => mode === "best" ? "La meilleure édition de chaque course, avec ses trois RCI et le nombre de finishers avec un index." : "Chaque édition, avec ses trois RCI et le nombre de finishers avec un index.",
    all_curves_sub: (k: number, m: Metric) => `Index de la 1re à la ${CURVE_PLACES}e place, pour les ${k} plateaux les plus relevés de tous les temps en ${label(m)}. Une courbe haute et plate : un plateau dense ; une courbe qui plonge : une tête qui se détache.`,
    season_sub: (n: number, m: Metric) => `${n > LIST_LIMIT ? `Les ${LIST_LIMIT} plateaux les plus relevés en ${label(m)}, sur ${n} courses : toutes sont dans le tableau plus bas.` : `${n} course${n > 1 ? "s" : ""} classée${n > 1 ? "s" : ""} par ${label(m)}.`} À droite, l'écart avec l'édition précédente.`,
    curves_title: "L'index selon le rang",
    curves_sub: (k: number, m: Metric) => `Index de la 1re à la ${CURVE_PLACES}e place, pour ${k > 1 ? `les ${k} plateaux les plus relevés` : "le plateau le plus relevé"} de la saison en ${label(m)}. Une courbe haute et plate : un plateau dense ; une courbe qui plonge : une tête qui se détache.`,
    curves_chart: (g: Gender) => `Index selon le rang, ${g === "F" ? "femmes" : "hommes"}`,
    table_title: "Tous les chiffres",
    table_sub: (y: number) => `Chaque course de la saison ${y}, avec ses trois RCI et le nombre de finishers avec un index.`,
    col: { race: "Course", prov: "Prov.", n: "Finishers", year: "Année" },
    top_help: "Les trois meilleurs scores publiés de la course sur l'échelle choisie (ITRA ou UTMB)",
    top_note: (scale: Scale) => ` Top 1 à 3 : les trois meilleurs scores ${scale.toUpperCase()} de la course, tels que publiés ; cliquer sur « Top 1 » classe les courses par meilleur score.`,
    trend_title: "Le niveau monte-t-il ?",
    trend_sub: (n: number, m: Metric) => `${label(m)} médian des courses, année par année (au moins ${n} courses par point).`,
    trend_chart: (m: Metric) => `${label(m)} médian par année`,
    women: "Femmes", men: "Hommes",
    verb: { up: "gagné", down: "perdu" },
    paired: (n: number, base: number, season: number) => `Sur les ${n} courses courues en ${base} et en ${season}, `,
    paired_g: (g: Gender, d: number, verb: string, m: Metric) => `${g === "F" ? "chez les femmes" : "chez les hommes"}, le ${label(m)} a ${verb} ${fmtNum("fr", Math.abs(d))} points en médiane`,
    paired_flat: (g: Gender) => `${g === "F" ? "chez les femmes" : "chez les hommes"}, le niveau est stable`,
    flat_note: `Sous ${STABLE_RCI} points, on parle de stabilité : les index ne sont pas assez précis pour aller plus loin.`,
    median_caveat: "La médiane de chaque année dépend aussi des courses présentes : la comparaison course par course est plus fiable.",
    movers_title: (base: number) => `Ce qui a bougé depuis ${base}`,
    movers_sub: (base: number, m: Metric) => `Écart de ${label(m)} entre la première édition depuis ${base} et la dernière, pour les courses qui en ont au moins trois.`,
    up: "En hausse", down: "En baisse",
    notes_title: "À savoir",
    coverage: (list: string) => `Le carnet ne contient pas toutes les courses du Canada : seulement celles qui ont au moins trois éditions et dont le top 10 atteint un RCI10 de 600 (700 pour les courses de moins de 15 km), avec des exceptions pour les courses récentes (une ou deux éditions en 2025–2026) qui atteignent déjà ce niveau. Courses par province : ${list}.`,
    notes: [
      "RCI N = moyenne des N premiers index moins leur écart-type. Le RCI5 regarde la pointe du plateau, le RCI20 sa profondeur : une course peut avoir un très bon RCI5 et un RCI20 modeste.",
      "Plusieurs courses n'ont qu'une ou deux éditions (Boréalys Mont-Tremblant, le 30 km Golden Trail Series du QMT, Grit & Grind, Alpenglow, Coaster Marathon, Trail des Collines…) : on ne peut pas encore dire si elles resteront aussi relevées.",
      "L'index des femmes est ramené à l'échelle des hommes (formules Enduraw). Au Canada, le RCI des femmes dépasse souvent celui des hommes : la conversion y est pour quelque chose, alors l'écart entre les deux se lit avec prudence.",
      "Les index ITRA et UTMB n'ont pas la même échelle : la page n'en utilise qu'un à la fois, celui choisi en haut de la page. Certaines éditions n'existent que sur l'un des deux.",
    ],
    empty: "Pas assez de courses avec ces filtres.",
  },
  en: {
    best_title: (y: number, m: Metric) => `The strongest field of ${y}, by ${label(m)}`,
    level: { world: "World-class", elite: "Elite international", strong: "Strong field", regional: "Regional field" },
    record: (prov: string) => prov === "all" ? "Canadian record" : `${PROV[prov]?.en ?? prov} record`,
    record_prev: (prov: string, v: string, name: string, y: number) => `The previous ${prov === "all" ? "Canadian" : PROV[prov]?.en ?? prov} record: ${v} (${name}, ${y}).`,
    season_title: (prov: string, y: number) => `Races in ${prov === "all" ? "Canada" : PROV[prov]?.en ?? prov} in ${y}`,
    best_title_all: (m: Metric) => `The strongest fields of all time, by ${label(m)}`,
    record_year: (y: number) => `in ${y}`,
    all_title: (prov: string, mode: AllTime) => `${mode === "best" ? "Races" : "Editions"} in ${prov === "all" ? "Canada" : PROV[prov]?.en ?? prov}, all seasons`,
    all_sub: (n: number, m: Metric, mode: AllTime) => `${mode === "best" ? `Each race's best edition, ranked by ${label(m)}` : `Every edition ranked on its own by ${label(m)}: a race can appear more than once`}${n > LIST_LIMIT ? `; the top ${LIST_LIMIT} here, all ${n} in the table below.` : "."}`,
    all_table_sub: (mode: AllTime) => mode === "best" ? "Each race's best edition, with its three RCIs and the number of finishers with an index." : "Every edition, with its three RCIs and the number of finishers with an index.",
    all_curves_sub: (k: number, m: Metric) => `Index from 1st to ${CURVE_PLACES}th place, for the ${k} strongest fields of all time by ${label(m)}. A high, flat curve: a deep field; a curve that drops: a few runners ahead of the rest.`,
    season_sub: (n: number, m: Metric) => `${n > LIST_LIMIT ? `The ${LIST_LIMIT} strongest fields by ${label(m)}, out of ${n} races: the table below has them all.` : `${n} race${n > 1 ? "s" : ""} ranked by ${label(m)}.`} On the right, the change from the previous edition.`,
    curves_title: "Index by finishing place",
    curves_sub: (k: number, m: Metric) => `Index from 1st to ${CURVE_PLACES}th place, for the season's ${k > 1 ? `${k} strongest fields` : "strongest field"} by ${label(m)}. A high, flat curve: a deep field; a curve that drops: a few runners ahead of the rest.`,
    curves_chart: (g: Gender) => `Index by finishing place, ${g === "F" ? "women" : "men"}`,
    table_title: "All the figures",
    table_sub: (y: number) => `Every race of the ${y} season, with its three RCIs and the number of finishers with an index.`,
    col: { race: "Race", prov: "Prov.", n: "Finishers", year: "Year" },
    top_help: "The race's three best published scores on the chosen scale (ITRA or UTMB)",
    top_note: (scale: Scale) => ` Top 1 to 3: the race's three best ${scale.toUpperCase()} scores as published; click "Top 1" to rank the races by best score.`,
    trend_title: "Is the level rising?",
    trend_sub: (n: number, m: Metric) => `Median ${label(m)} of the races, year by year (at least ${n} races per point).`,
    trend_chart: (m: Metric) => `Median ${label(m)} per year`,
    women: "Women", men: "Men",
    verb: { up: "gained", down: "lost" },
    paired: (n: number, base: number, season: number) => `Across the ${n} races held in both ${base} and ${season}, `,
    paired_g: (g: Gender, d: number, verb: string, m: Metric) => `${g === "F" ? "women's" : "men's"} ${label(m)} ${verb} ${fmtNum("en", Math.abs(d))} points (median)`,
    paired_flat: (g: Gender) => `the ${g === "F" ? "women's" : "men's"} level held steady`,
    flat_note: `Under ${STABLE_RCI} points we call it stable: the indexes are not precise enough to say more.`,
    median_caveat: "Each year's median also depends on which races were held: the race-by-race comparison is more reliable.",
    movers_title: (base: number) => `What moved since ${base}`,
    movers_sub: (base: number, m: Metric) => `${label(m)} change between the first edition since ${base} and the latest, for races with at least three.`,
    up: "Rising", down: "Falling",
    notes_title: "Good to know",
    coverage: (list: string) => `The notebook does not hold every Canadian race: only those with at least three editions whose top 10 reaches an RCI10 of 600 (700 for races under 15 km), with exceptions for recent races (one or two editions in 2025–2026) that already reach that level. Races per province: ${list}.`,
    notes: [
      "RCI N = mean of the top N indexes minus their standard deviation. RCI5 looks at the front of the field, RCI20 at its depth: a race can have a very high RCI5 and a modest RCI20.",
      "Several races have only one or two editions (Boréalys Mont-Tremblant, QMT's 30 km Golden Trail Series race, Grit & Grind, Alpenglow, Coaster Marathon, Trail des Collines…): too early to tell whether they will stay this strong.",
      "Women's index is mapped onto the men's scale (Enduraw formulas). In Canada, the women's RCI is often higher than the men's: the mapping plays a part, so read the gap between the two with care.",
      "ITRA and UTMB indexes are not on the same scale, so the page uses one at a time, the one picked at the top of the page. Some editions exist on only one of them.",
    ],
    empty: "Not enough races with these filters.",
  },
};

type Level = "world" | "elite" | "strong" | "regional";
const level = (v: number): Level => v >= 900 ? "world" : v >= 850 ? "elite" : v >= 750 ? "strong" : "regional";

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// [year, value] on this scale, oldest first.
function history(race: RaceSummary, st: CanadaState, g: Gender): [number, number][] {
  return race.editions
    .map(e => [e.year, onScale(e, st.scale, g)?.[st.metric]] as [number, number | null | undefined])
    .filter((p): p is [number, number] => p[1] != null)
    .sort((a, b) => a[0] - b[0]);
}

export const isCanada = (r: RaceSummary) => r.country === "CA";

// Provinces with at least one race, most races first.
export function provinces(races: RaceSummary[]) {
  const count = new Map<string, number>();
  for (const r of races) if (isCanada(r) && r.region) count.set(r.region, (count.get(r.region) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]);
}

export const selection = (races: RaceSummary[], prov: string) => races.filter(r => isCanada(r) && (prov === "all" || r.region === prov));

// Seasons with at least one race, newest first, and the default one.
export function canadaSeasons(races: RaceSummary[], st: CanadaState) {
  const count = new Map<number, number>();
  for (const r of selection(races, st.prov)) {
    const years = new Set((["F", "M"] as const).flatMap(g => history(r, st, g).map(p => p[0])));
    for (const y of years) count.set(y, (count.get(y) ?? 0) + 1);
  }
  const years = [...count.keys()].sort((a, b) => b - a);
  return { years, def: years.find(y => count.get(y)! >= MIN_SEASON_RACES) ?? years[0] };
}

// The season the page is about; for all-time, the newest one (the trend and the movers run up to it).
export function resolveSeason(races: RaceSummary[], st: CanadaState) {
  const { years, def } = canadaSeasons(races, st);
  if (st.season === "all") return years[0];
  return st.season != null && years.includes(st.season) ? st.season : def;
}

// All-time rows: every edition on this scale (or each race's best one), strongest first.
function allTimeRows(races: RaceSummary[], st: CanadaState, g: Gender): Row[] {
  const rows = selection(races, st.prov).flatMap(race => {
    const h = history(race, st, g);
    const eds = race.editions.flatMap(e => {
      const b = onScale(e, st.scale, g), v = b?.[st.metric];
      return v != null ? [{ race, year: e.year, rci10: v, n: b?.n ?? 0, delta: null, prev: null, history: h } as Row] : [];
    }).sort((a, b) => b.rci10 - a.rci10);
    return st.allTime === "best" ? eds.slice(0, 1) : eds;
  });
  return rows.sort((a, b) => b.rci10 - a.rci10 || b.year - a.year);
}

// The ranked rows the page shows: one season, or all-time.
const seasonRows = (races: RaceSummary[], st: CanadaState, season: number, g: Gender) =>
  st.season === "all" ? allTimeRows(races, st, g) : rank(selection(races, st.prov), g, season, "all", st.scale, st.metric);

// Races whose curves the page draws: the strongest fields of the season, per gender.
export function curveTargets(races: RaceSummary[], st: CanadaState) {
  const season = resolveSeason(races, st);
  if (season == null) return [];
  return (["F", "M"] as const).flatMap(g => seasonRows(races, st, season, g).slice(0, CURVE_RACES).map(r => ({ id: r.race.id, year: r.year })));
}
export const curveKey = (id: string, year: number, scale: Scale, g: Gender) => `${id}|${year}|${scale}|${g}`;

// Normalized index by gender place (top 50), read from a race file, for each scale and gender of one edition.
export function curvesOf(race: Race, year: number) {
  const out = new Map<string, number[]>();
  const e = race.editions.find(x => x.year === year);
  if (!e) return out;
  for (const scale of ["itra", "utmb"] as const) {
    const src = scale === "itra" ? e.sources.itra ?? e.sources.legacy : e.sources.utmb;
    for (const g of ["F", "M"] as const) if (src?.[g]?.curve?.length) out.set(curveKey(race.id, year, scale, g), src[g]!.curve);
  }
  return out;
}

function best(lang: Lang, sel: RaceSummary[], st: CanadaState, season: number, g: Gender) {
  const s = TEXT[lang];
  const all = sel.flatMap(race => history(race, st, g).map(([year, v]) => ({ race, year, v })));
  const allTime = st.season === "all";
  const top = all.filter(x => allTime || x.year === season).sort((a, b) => b.v - a.v)[0];
  if (!top) return "";
  if (allTime) return `<div class="kpi ${g.toLowerCase()}">
    <p class="kpi-label">${g === "F" ? s.women : s.men}<span class="muted"> · ${label(st.metric)}</span></p>
    <p class="kpi-value num">${fmtNum(lang, top.v, 1)}</p>
    <p class="kpi-race"><a href="${racePath(lang, top.race.id)}">${esc(top.race.name)}</a> <span class="muted">${s.record_year(top.year)}</span></p>
    <p class="kpi-ctx muted">${s.level[level(top.v)]} · <strong>${s.record(st.prov)}</strong></p>
  </div>`;
  const before = all.filter(x => x.year < season).sort((a, b) => b.v - a.v)[0];
  const isRecord = !before || top.v > before.v;
  return `<div class="kpi ${g.toLowerCase()}">
    <p class="kpi-label">${g === "F" ? s.women : s.men}<span class="muted"> · ${label(st.metric)} ${season}</span></p>
    <p class="kpi-value num">${fmtNum(lang, top.v, 1)}</p>
    <p class="kpi-race"><a href="${racePath(lang, top.race.id)}">${esc(top.race.name)}</a></p>
    <p class="kpi-ctx muted">${s.level[level(top.v)]}${isRecord ? ` · <strong>${s.record(st.prov)}</strong>` : ""}</p>
    ${isRecord && before ? `<p class="kpi-prev muted">${s.record_prev(st.prov, fmtNum(lang, before.v, 1), esc(before.race.name), before.year)}</p>` : ""}
  </div>`;
}

// Ranked list with the province under each race (a flag would always be the same here).
function list(lang: Lang, rows: Row[], g: Gender, showProv: boolean, showYear = false) {
  if (!rows.length) return `<p class="empty muted">${TEXT[lang].empty}</p>`;
  const meta = (r: Row) => [showYear ? String(r.year) : "", showProv && r.race.region ? provName(lang, r.race.region) : ""].filter(Boolean).join(" · ");
  return `<ol class="ranking ${g.toLowerCase()}">${rows.map((r, i) => `
    <li>
      <span class="pos num">${i + 1}</span>
      <a class="name" href="${racePath(lang, r.race.id)}">
        <span class="label">${esc(r.race.name)}${meta(r) ? `<small class="meta">${meta(r)}</small>` : ""}</span>
      </a>
      ${sparkline(r.history, g)}
      <span class="value num">${fmtNum(lang, r.rci10, 1)}</span>
      <span class="delta num ${r.delta == null ? "" : r.delta >= 0 ? "up" : "down"}">${r.delta == null ? "" : fmtDelta(lang, r.delta)}</span>
    </li>`).join("")}</ol>`;
}

function curvesSection(lang: Lang, races: RaceSummary[], st: CanadaState, season: number, curves: Map<string, number[]>) {
  const s = TEXT[lang];
  const card = (g: Gender) => {
    const rows = seasonRows(races, st, season, g).slice(0, CURVE_RACES);
    const series = rows.map((r, k) => ({
      label: st.season === "all" ? `${r.race.name} ${r.year}` : r.race.name, cls: `c${k + 1}`,
      pts: (curves.get(curveKey(r.race.id, r.year, st.scale, g)) ?? []).slice(0, CURVE_PLACES).map((v, i) => [i + 1, v] as [number, number]),
    })).filter(x => x.pts.length);
    const chart = series.length ? seriesChart(series, { name: s.curves_chart(g), fmt: v => fmtNum(lang, v), yStep: 50, xTicks: [1, 5, 10, 15, 20], dots: false, narrow: true }) : "";
    return `<div class="card">
      <h3 class="g-title ${g.toLowerCase()}">${g === "F" ? s.women : s.men}</h3>
      ${chart ? `<div class="legend curves">${series.map(x => `<span class="${x.cls}">${esc(x.label)}</span>`).join("")}</div>${chart}` : `<p class="muted">${s.empty}</p>`}
    </div>`;
  };
  return `<section class="curves-section">
    <div class="section-head"><div><h2>${s.curves_title}</h2><p class="muted">${(st.season === "all" ? s.all_curves_sub : s.curves_sub)(Math.min(CURVE_RACES, Math.max(...(["F", "M"] as const).map(g => seasonRows(races, st, season, g).length))), st.metric)}</p></div></div>
    <div class="pair">${card("F")}${card("M")}</div>
  </section>`;
}

function tableSection(lang: Lang, races: RaceSummary[], st: CanadaState, season: number, podiums: Podiums) {
  const s = TEXT[lang];
  const table = (g: Gender) => {
    const rows = seasonRows(races, st, season, g);
    if (!rows.length) return `<p class="muted">${s.empty}</p>`;
    const allTime = st.season === "all";
    const cell = (r: Row, m: Metric) => {
      const e = r.race.editions.find(x => x.year === r.year);
      const v = e ? onScale(e, st.scale, g)?.[m] : null;
      return `<td class="num${m === st.metric ? " on" : ""}">${v != null ? fmtNum(lang, v) : "–"}</td>`;
    };
    // Top 1–3: the field's best published scores on the scale (not normalized), sortable by score.
    const top = (r: Row, i: number) => {
      const p = podiums[`${r.race.id}|${r.year}|${st.scale}|${g}`]?.[i];
      if (!p) return `<td class="top-cell">–</td>`;
      const name = esc(displayName(p[0]));
      return `<td class="top-cell" data-sort="${p[1]}">${p[2] ? `<a href="${athletePath(lang, p[2])}">${name}</a>` : name} <span class="num score">${p[1]}</span></td>`;
    };
    return `<div class="table-wrap"><table class="figures sortable">
      <thead><tr><th class="num" data-sort-first="asc">#</th><th>${s.col.race}</th>${allTime ? `<th class="num">${s.col.year}</th>` : ""}<th>${s.col.prov}</th><th class="num">${s.col.n}</th>${METRICS.map(m => `<th class="num${m === st.metric ? " on" : ""}">${label(m)}</th>`).join("")}${[1, 2, 3].map(k => `<th title="${s.top_help}">Top ${k}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td data-sort="${esc(r.race.name)}"><a href="${racePath(lang, r.race.id)}">${esc(r.race.name)}</a></td>${allTime ? `<td class="num">${r.year}</td>` : ""}<td>${r.race.region ?? ""}</td><td class="num">${r.n}</td>${METRICS.map(m => cell(r, m)).join("")}${[0, 1, 2].map(k => top(r, k)).join("")}</tr>`).join("")}</tbody>
    </table></div>`;
  };
  return `<section class="table-section">
    <div class="section-head"><div><h2>${s.table_title}</h2><p class="muted">${st.season === "all" ? s.all_table_sub(st.allTime) : s.table_sub(season)}${s.top_note(st.scale)}</p></div></div>
    <div class="card"><h3 class="g-title f">${s.women}</h3>${table("F")}</div>
    <div class="card"><h3 class="g-title m">${s.men}</h3>${table("M")}</div>
  </section>`;
}

function trendSection(lang: Lang, sel: RaceSummary[], st: CanadaState, season: number) {
  const s = TEXT[lang];
  const pts = { F: [] as [number, number][], M: [] as [number, number][] };
  for (let y = FIRST_TREND_YEAR; y <= season; y++) {
    for (const g of ["F", "M"] as const) {
      const vals = sel.flatMap(r => history(r, st, g).filter(p => p[0] === y).map(p => p[1]));
      if (vals.length >= MIN_YEAR_RACES) pts[g].push([y, Math.round(median(vals))]);
    }
  }
  const chart = seriesChart([
    { label: s.women, cls: "f", pts: pts.F },
    { label: s.men, cls: "m", pts: pts.M },
  ], { name: s.trend_chart(st.metric), fmt: v => fmtNum(lang, v), yStep: 25, narrow: true });

  // Same races at both ends: the first season from BASE_FROM with enough races, against the selected one.
  const count = (y: number) => sel.filter(r => (["F", "M"] as const).some(g => history(r, st, g).some(p => p[0] === y))).length;
  let base = BASE_FROM;
  while (base < season && count(base) < MIN_BASE_RACES) base++;
  const paired = (["F", "M"] as const).map(g => {
    const ds = sel.flatMap(r => {
      const h = new Map(history(r, st, g));
      return h.has(base) && h.has(season) ? [h.get(season)! - h.get(base)!] : [];
    });
    return { g, n: ds.length, d: ds.length ? median(ds) : null };
  });
  const n = Math.max(...paired.map(p => p.n));
  const clauses = paired.filter(p => p.d != null).map(p => {
    const tr = trend(p.d!);
    return tr === "flat" ? s.paired_flat(p.g) : s.paired_g(p.g, p.d!, s.verb[tr], st.metric);
  });
  const sentence = n && base < season ? `${s.paired(n, base, season)}${clauses.join(lang === "fr" ? ", et " : ", and ")}.` : "";

  return { base, html: `<section>
    <div class="section-head"><div><h2>${s.trend_title}</h2><p class="muted">${s.trend_sub(MIN_YEAR_RACES, st.metric)}</p></div></div>
    <div class="card trend">
      ${sentence ? `<p class="takeaway">${sentence}</p>` : ""}
      ${chart ? `<div class="legend"><span class="key f">${s.women}</span><span class="key m">${s.men}</span></div>${chart}` : `<p class="muted">${s.empty}</p>`}
      <p class="muted small">${s.flat_note} ${s.median_caveat}</p>
    </div>
  </section>` };
}

function movers(lang: Lang, sel: RaceSummary[], st: CanadaState, season: number, base: number) {
  const s = TEXT[lang];
  const moves = (g: Gender) => sel.flatMap(race => {
    const h = history(race, st, g).filter(p => p[0] >= base && p[0] <= season);
    if (h.length < 3 || h[h.length - 1][0] < season - 1) return [];
    const [first, last] = [h[0], h[h.length - 1]];
    return [{ race, first, last, d: last[1] - first[1] }];
  }).sort((a, b) => b.d - a.d);
  const row = (m: ReturnType<typeof moves>[number], i: number) => `<li>
      <span class="pos num">${i + 1}</span>
      <a class="name" href="${racePath(lang, m.race.id)}"><span class="label">${esc(m.race.name)}<small class="meta">${m.first[0]} → ${m.last[0]} · ${fmtNum(lang, m.first[1])} → ${fmtNum(lang, m.last[1])}</small></span></a>
      <span class="value num">${fmtDelta(lang, m.d)}</span>
    </li>`;
  const card = (g: Gender) => {
    const all = moves(g);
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
    <div class="section-head"><div><h2>${s.movers_title(base)}</h2><p class="muted">${s.movers_sub(base, st.metric)}</p></div></div>
    <div class="pair">${card("F")}${card("M")}</div>
  </section>`;
}

export function canadaView(lang: Lang, races: RaceSummary[], st: CanadaState = DEFAULT_STATE, curves = new Map<string, number[]>(), podiums: Podiums = {}) {
  const s = TEXT[lang];
  const sel = selection(races, st.prov);
  const season = resolveSeason(races, st);
  if (season == null) return `<p class="muted">${s.empty}</p>`;
  const lists = { F: seasonRows(races, st, season, "F"), M: seasonRows(races, st, season, "M") };
  const n = new Set([...lists.F, ...lists.M].map(r => r.race.id)).size;
  const trendPart = trendSection(lang, sel, st, season);
  const showProv = st.prov === "all";
  const coverage = provinces(races).map(([p, k]) => `${provName(lang, p)} ${k}`).join(", ");
  return `
  <section>
    <div class="section-head"><h2>${st.season === "all" ? s.best_title_all(st.metric) : s.best_title(season, st.metric)}</h2></div>
    <div class="kpis">${best(lang, sel, st, season, "F")}${best(lang, sel, st, season, "M")}</div>
  </section>
  <section>
    <div class="section-head"><div>${st.season === "all"
      ? `<h2>${s.all_title(st.prov, st.allTime)}</h2><p class="muted">${s.all_sub(Math.max(lists.F.length, lists.M.length), st.metric, st.allTime)}</p>`
      : `<h2>${s.season_title(st.prov, season)}</h2><p class="muted">${s.season_sub(n, st.metric)}</p>`}</div></div>
    <div class="pair">
      <div class="card"><h3 class="g-title f">${s.women}</h3>${list(lang, lists.F.slice(0, LIST_LIMIT), "F", showProv, st.season === "all")}</div>
      <div class="card"><h3 class="g-title m">${s.men}</h3>${list(lang, lists.M.slice(0, LIST_LIMIT), "M", showProv, st.season === "all")}</div>
    </div>
  </section>
  ${curvesSection(lang, races, st, season, curves)}
  ${tableSection(lang, races, st, season, podiums)}
  ${trendPart.html}
  ${movers(lang, sel, st, season, trendPart.base)}
  <section class="notes">
    <h2>${s.notes_title}</h2>
    <ul><li>${s.coverage(coverage)}</li>${s.notes.map(x => `<li>${x}</li>`).join("")}</ul>
  </section>`;
}
