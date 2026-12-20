// Best runners of a country on UTMB (Canada page): ranked by UTMB Index, mean of the best three races or best race.
// Data: data/canada-runners.json, from scripts/national-runners.mjs. Shared by the build and the browser.
import { athletePath, fmtNum, type Lang } from "./i18n";
import { esc, place } from "./athletes";
import { displayName } from "./names";
import type { Gender } from "./types";

export type RunnerSort = "index" | "mean3" | "best";
type Race = [score: number, label: string, year: number, place: number, of: number];
export interface NationalRunner { name: string; sex: Gender; uri: string; index: number | null; races: Race[]; id?: string }
export interface National { day: string; since: string; runners: NationalRunner[] }
export const PAGE = 10, MORE = 40;

export const TEXT = {
  fr: {
    title: "Les meilleurs coureurs canadiens",
    sub: (n: number, extra: number, day: string) => `Les ${n} premières femmes et les ${n} premiers hommes de nationalité canadienne au classement UTMB, au ${day}, et ${extra} autres de même niveau. Toutes leurs courses notées comptent, au Canada comme ailleurs, même hors du carnet.`,
    by: "Classer par", index: "UTMB Index", mean3: "Moyenne des 3 meilleures", best: "Meilleure course",
    races: "Ses meilleures courses", more: "Voir la suite", csv: "Télécharger les résultats (CSV)", profile: "Profil UTMB",
    of: "sur", failed: "La liste n'a pas pu être chargée.",
    note: "Index et scores UTMB, quel que soit le choix ITRA / UTMB en haut de page. Courses des 36 derniers mois. L'index mesure le niveau actuel, il peut être plus bas que le meilleur score. UTMB le retire après 24 mois sans course notée. Les coureurs sans index, ou au-delà de la 150e place, n'apparaissent que dans les deux autres classements, s'ils ont couru une course du carnet. La nationalité est celle du profil UTMB.",
  },
  en: {
    title: "Canada's best runners",
    sub: (n: number, extra: number, day: string) => `The top ${n} women and top ${n} men of Canadian nationality in the UTMB ranking, as of ${day}, plus ${extra} others of the same level. All their scored races count, in Canada or abroad, even outside the notebook.`,
    by: "Rank by", index: "UTMB Index", mean3: "Mean of best 3", best: "Best race",
    races: "Best races", more: "Show more", csv: "Download the results (CSV)", profile: "UTMB profile",
    of: "of", failed: "The list could not be loaded.",
    note: "UTMB indexes and scores, whatever the ITRA / UTMB choice at the top of the page. Races of the last 36 months. The index measures current level and can be lower than the best score. UTMB removes it after 24 months without a scored race. Runners without an index, or beyond 150th place, only appear in the other two rankings, if they ran a race of the notebook. Nationality is the one on the UTMB profile.",
  },
};

const mean3 = (r: NationalRunner) => (r.races.length < 3 ? null : r.races.slice(0, 3).reduce((s, x) => s + x[0], 0) / 3);
const VALUE: Record<RunnerSort, (r: NationalRunner) => number | null> = { index: r => r.index, mean3, best: r => r.races[0]?.[0] ?? null };

export function nationalList(lang: Lang, data: National, g: Gender, by: RunnerSort, limit = PAGE) {
  const s = TEXT[lang];
  const rows = data.runners.filter(r => r.sex === g).map(r => ({ r, v: VALUE[by](r) })).filter((x): x is { r: NationalRunner; v: number } => x.v != null)
    .sort((a, b) => b.v - a.v || (b.r.index ?? 0) - (a.r.index ?? 0));
  const fmt = (v: number) => (by === "mean3" ? fmtNum(lang, v, 1) : String(v));
  const race = ([score, label, year, rank, of]: Race) =>
    `<li><span class="num">${score}</span> <span>${esc(label)} ${year} <small class="muted">${place(lang, rank, g)} ${s.of} ${of}</small></span></li>`;
  return `<ol class="ranking people ${g.toLowerCase()}">${rows.slice(0, limit).map(({ r, v }) => {
    const name = esc(displayName(r.name)), pos = rows.findIndex(x => x.v === v) + 1;      // ties share a place
    const utmb = `https://utmb.world/runner/${encodeURIComponent(r.uri)}`;
    return `
    <li>
      <span class="pos num">${pos}</span>
      <div class="who"><span class="name">${r.id ? `<a href="${athletePath(lang, r.id)}">${name}</a>` : name}</span>
        ${r.races.length ? `<details><summary>${esc(r.races[0][1])} ${r.races[0][2]}</summary>
        <p class="eyebrow">${s.races}</p><ol class="best">${r.races.map(race).join("")}</ol>
        <a class="ext" href="${utmb}" rel="noopener">${s.profile} ↗</a></details>` : ""}</div>
      <span class="value num">${fmt(v)}</span>
    </li>`;
  }).join("")}</ol>
  ${rows.length > limit ? `<button type="button" class="more" data-more="${g}">${s.more}</button>` : ""}`;
}

// Runners who also have a page here, matched on name; a name shared by two runners stays without a link.
export function linkRunners(data: National, entries: [string, string, Gender, string | null, ...unknown[]][], nat: string) {
  const fold = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(" ");
  const ids = new Map<string, string | null>();
  for (const e of entries) if (e[3] === nat) { const k = e[2] + fold(e[1]); ids.set(k, ids.has(k) ? null : e[0]); }
  for (const r of data.runners) { const id = ids.get(r.sex + fold(displayName(r.name))); if (id) r.id = id; }
  return data;
}
