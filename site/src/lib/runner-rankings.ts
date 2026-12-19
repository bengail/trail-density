// Runner rankings (runners page): each runner's best race score, the mean of their best three, or every performance
// (a runner may then hold several lines), filtered by season, nationality, format and race country. Shared by the build (default view) and the browser (filters).
// Data: data/performances/<year>.json, written by scripts/export.mjs.
import { normalize, normalizationFor } from "../../../scripts/lib/stats.mjs";
import { athletePath, countryName, flag, fmtNum, type Lang } from "./i18n";
import { esc, place } from "./athletes";
import type { Format, Gender, Performance, Performances, RaceSummary, Scale } from "./types";

export type By = "best" | "mean3" | "all";
export interface Filters { season: number | "all"; nat: string; format: string; country: string; by: By }
export const PAGE = 10, MORE = 40;

export const TEXT = {
  fr: {
    title: "Classement des coureurs",
    sub: "Qui a signé les meilleures courses de la saison ? Une ligne par coureur, ou toutes les performances, même plusieurs de la même personne.",
    nat: "Nationalité", country: "Course courue en", by: "Critère", every_season: "Toutes les saisons",
    anyone: "Toutes", anywhere: "Tous les pays", best: "Meilleur score", mean3: "Moyenne des 3 meilleurs", all: "Toutes les performances",
    count: (n: string, g: Gender, min: number) => `${n} ${g === "F" ? "classée" : "classé"}${n === "0" || n === "1" ? "" : "s"} · scores de ${min} et plus`,
    count_all: (n: string, min: number) => `${n} performance${n === "0" || n === "1" ? "" : "s"} · scores de ${min} et plus`,
    more: "Voir la suite", find: "Chercher un coureur ↓", none: "Personne avec ces critères. Élargissez la saison ou le format.",
    none3: "Personne n'a trois scores avec ces critères. Essayez le meilleur score ou toutes les saisons.",
    mapped: "ramené", failed: "Le classement n'a pas pu être chargé.",
    note: "Ce classement ne couvre que les courses du carnet : beaucoup de courses canadiennes et les grandes courses internationales. Pour les autres pays, il manque de nombreux coureurs. Chez les femmes, le grand chiffre est le score publié ; « ramené » le place sur l'échelle des hommes (formules d'Enduraw).",
  },
  en: {
    title: "Runner rankings",
    sub: "Who ran the best races of the season? One line per runner, or every performance, even several by the same person.",
    nat: "Nationality", country: "Race held in", by: "Ranked by", every_season: "All seasons",
    anyone: "All", anywhere: "All countries", best: "Best score", mean3: "Mean of best 3", all: "All performances",
    count: (n: string, _g: Gender, min: number) => `${n} ranked · scores of ${min} and up`,
    count_all: (n: string, min: number) => `${n} performance${n === "1" ? "" : "s"} · scores of ${min} and up`,
    more: "Show more", find: "Find a runner ↓", none: "Nobody matches. Try a wider season or format.",
    none3: "Nobody has three scores here. Try the best score, or all seasons.",
    mapped: "mapped", failed: "The ranking could not be loaded.",
    note: "This ranking only covers the notebook's races: many Canadian races and the big international ones. For other countries, many runners are missing. For women, the large figure is the published score; “mapped” places it on the men's scale (Enduraw formulas).",
  },
};
// Same minimums as PERFORMANCE_MIN in scripts/export.mjs.
const MIN: Record<Gender, number> = { M: 650, F: 500 };

interface Perf { race: RaceSummary; year: number; rank: number | null; score: number }
export interface RunnerRow { name: string; nat: string | null; id: string; pos: number; value: number; mapped: number; perfs: Perf[] }
export type Seasons = Map<number, Performances>;

function* matching(data: Seasons, races: Map<string, RaceSummary>, g: Gender, scale: Scale, f: Filters, skipNat = false, skipCountry = false) {
  for (const [year, season] of data) {
    if (f.season !== "all" && year !== f.season) continue;
    for (const row of season[g]) {
      const race = races.get(row[3]), score = scale === "itra" ? row[5] : row[6];
      if (!race || score == null) continue;
      if (f.format !== "all" && race.format !== f.format as Format) continue;
      if (!skipNat && f.nat && row[1] !== f.nat) continue;
      if (!skipCountry && f.country && race.country !== f.country) continue;
      yield { row, perf: { race, year, rank: row[4], score } as Perf };
    }
  }
}

// Runners without a page have no id: name and nationality stand in for it.
const keyOf = (r: Performance) => r[2] || `${r[0]}|${r[1]}`;

export function rankRunners(data: Seasons, races: Map<string, RaceSummary>, g: Gender, scale: Scale, f: Filters): RunnerRow[] {
  const runners = new Map<string, { row: Performance; perfs: Perf[] }>();
  for (const { row, perf } of matching(data, races, g, scale, f)) {
    // Every performance: one line each, whoever ran it.
    const k = f.by === "all" ? String(runners.size) : keyOf(row), cur = runners.get(k);
    if (cur) cur.perfs.push(perf); else runners.set(k, { row, perfs: [perf] });
  }
  const size = f.by === "mean3" ? 3 : 1;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const rows: RunnerRow[] = [];
  for (const { row, perfs } of runners.values()) {
    if (perfs.length < size) continue;
    const top = perfs.sort((a, b) => b.score - a.score || b.year - a.year).slice(0, size);
    rows.push({
      name: row[0], nat: row[1], id: row[2], pos: 0, perfs: top, value: mean(top.map(p => p.score)),
      mapped: mean(top.map(p => normalize(p.score, normalizationFor(scale, g)))),
    });
  }
  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || b.perfs[0].year - a.perfs[0].year);
  rows.forEach((r, i) => { r.pos = i && rows[i - 1].value === r.value ? rows[i - 1].pos : i + 1; });   // ties share a place
  return rows;
}

// <option>s of the nationality and race-country menus: what the other filters leave, with the number of runners.
// The current choice stays in the list even when nobody is left.
export function countryOptions(lang: Lang, data: Seasons, races: Map<string, RaceSummary>, scale: Scale, f: Filters, kind: "nat" | "country") {
  const found = new Map<string, Set<string>>();
  for (const g of ["F", "M"] as const) for (const { row, perf } of matching(data, races, g, scale, f, kind === "nat", kind === "country")) {
    const c = kind === "nat" ? row[1] : perf.race.country;
    if (c) (found.get(c) ?? found.set(c, new Set()).get(c)!).add(g + keyOf(row));
  }
  if (f[kind] && !found.has(f[kind])) found.set(f[kind], new Set());
  const s = TEXT[lang];
  return `<option value="">${kind === "nat" ? s.anyone : s.anywhere}</option>` + [...found]
    .map(([c, who]) => ({ c, n: who.size, name: countryName(lang, c) }))
    .sort((a, b) => a.name.localeCompare(b.name, lang))
    .map(o => `<option value="${esc(o.c)}"${o.c === f[kind] ? " selected" : ""}>${esc(o.name)} (${o.n})</option>`).join("");
}

export function runnerList(lang: Lang, rows: RunnerRow[], g: Gender, f: Filters, limit = PAGE) {
  const s = TEXT[lang];
  if (!rows.length) return `<p class="empty muted">${f.by === "mean3" ? s.none3 : s.none}</p>`;
  const fmt = (v: number) => (f.by === "mean3" ? fmtNum(lang, v, 1) : String(Math.round(v)));
  const meta = (p: Perf) => `${esc(p.race.name)}${f.season === "all" ? ` ${p.year}` : ""}${p.rank == null ? "" : ` (${place(lang, p.rank, g)})`}`;
  const n = rows.length.toLocaleString(lang === "fr" ? "fr-CA" : "en-US");
  return `<p class="muted sub">${f.by === "all" ? s.count_all(n, MIN[g]) : s.count(n, g, MIN[g])}</p>
  <ol class="ranking people ${g.toLowerCase()}">${rows.slice(0, limit).map(r => `
    <li>
      <span class="pos num">${r.pos}</span>
      <span class="who"><span class="name">${flag(r.nat)} ${r.id ? `<a href="${athletePath(lang, r.id)}">${esc(r.name)}</a>` : esc(r.name)}</span>
        <small class="meta">${r.perfs.map(meta).join(" · ")}</small></span>
      <span class="value num">${fmt(r.value)}${g === "F" ? `<small>${s.mapped} ${fmt(r.mapped)}</small>` : ""}</span>
    </li>`).join("")}</ol>
  ${rows.length > limit ? `<button type="button" class="more" data-more="${g}">${s.more}</button>` : ""}`;
}

export const raceMap = (races: RaceSummary[]) => new Map(races.map(r => [r.id, r]));
