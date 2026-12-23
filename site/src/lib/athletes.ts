// Runner pages and head-to-heads, rendered from athletes/<id>.json in the browser (and at build time for defaults).
import { t, flag, countryName, fmtNum, fmtTime, racePath, athletePath, duelPath, SOURCES, type Lang } from "./i18n";
import { seriesChart } from "./charts";
import type { Athlete, AthleteEntry, AthleteResult, Gender, Scale } from "./types";

export const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const fold = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Places agree with the runner: "1er" for a man, "1re" for a woman.
export function place(lang: Lang, n: number, g: Gender) {
  if (lang === "fr") return n === 1 ? (g === "F" ? "1re" : "1er") : `${n}e`;
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function stats(a: Athlete) {
  const ranked = a.results.filter(r => r.rank != null);
  return {
    starts: a.results.length,
    wins: ranked.filter(r => r.rank === 1).length,
    podiums: ranked.filter(r => r.rank! <= 3).length,
    top10: ranked.filter(r => r.rank! <= 10).length,
  };
}

// The scale with the most scores: ITRA unless UTMB covers clearly more of this runner's races.
export function scaleOf(...athletes: Athlete[]): Scale {
  const n = (s: Scale) => athletes.flatMap(a => a.results).filter(r => r[s] != null).length;
  return n("utmb") > n("itra") * 1.5 ? "utmb" : "itra";
}

function best(a: Athlete, scale: Scale) {
  return a.results.filter(r => r[scale] != null).sort((x, y) => y[scale]! - x[scale]! || y.year - x.year)[0] ?? null;
}

// Best score of each season, oldest first.
function seasons(a: Athlete, scale: Scale): [number, number][] {
  const m = new Map<number, number>();
  for (const r of a.results) if (r[scale] != null) m.set(r.year, Math.max(m.get(r.year) ?? 0, r[scale]!));
  return [...m].sort((x, y) => x[0] - y[0]);
}

function header(lang: Lang, a: Athlete) {
  const s = t(lang);
  return `<p class="eyebrow">${flag(a.nat)} ${esc(s.athlete_meta(a.gender === "F" ? s.woman : s.man, countryName(lang, a.nat), a.results.length))}</p>`;
}

function kpis(lang: Lang, a: Athlete, scale: Scale) {
  const s = t(lang);
  const st = stats(a), b = best(a, scale);
  const cell = (label: string, value: string, note = "") =>
    `<div class="kpi"><dt>${label}</dt><dd class="num">${value}</dd>${note ? `<dd class="note">${note}</dd>` : ""}</div>`;
  return `<dl class="kpis ${a.gender.toLowerCase()}">
    ${cell(s.starts, String(st.starts))}
    ${cell(s.wins, String(st.wins))}
    ${cell(s.podiums, String(st.podiums))}
    ${cell(s.top10, String(st.top10))}
    ${b ? cell(s.best_score, String(Math.round(b[scale]!)), `${esc(s.best_score_at(b.name, b.year))} · ${SOURCES[scale]}`) : ""}
  </dl>`;
}

function resultsTable(lang: Lang, a: Athlete) {
  const s = t(lang);
  const rows = a.results.map(r => `
    <tr>
      <td class="num">${r.year}</td>
      <td class="race" data-sort="${esc(r.name)}"><a href="${racePath(lang, r.race)}">${flag(r.country)} ${esc(r.name)}</a></td>
      <td class="num place" data-sort="${r.rank ?? ""}">${r.rank == null ? "–" : `<b>${place(lang, r.rank, a.gender)}</b>${r.n ? ` <small>${s.of_n(r.n)}</small>` : ""}`}</td>
      <td class="num" data-sort="${r.time_s ?? ""}">${fmtTime(r.time_s)}</td>
      <td class="num">${r.itra == null ? "–" : Math.round(r.itra)}</td>
      <td class="num">${r.utmb == null ? "–" : Math.round(r.utmb)}</td>
      <td class="num muted">${r.rci10 == null ? "–" : fmtNum(lang, r.rci10)}</td>
    </tr>`).join("");
  return `<div class="table-scroll"><table class="results sortable">
    <thead><tr><th>${s.year}</th><th>${s.race}</th><th data-sort-first="asc">${s.place}</th><th data-sort-first="asc">${s.time}</th><th>ITRA</th><th>UTMB</th><th>${s.field_rci}</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function rivalsList(lang: Lang, a: Athlete) {
  const s = t(lang);
  if (!a.rivals.length) return "";
  return `<section class="card">
    <h2>${s.rivals}</h2>
    <p class="muted sub">${s.rivals_sub}</p>
    <ul class="rivals">${a.rivals.map(r => `
      <li><a href="${duelPath(lang, a.id, r.id)}" rel="nofollow"><span class="who">${flag(r.nat)} ${esc(r.name)}</span>
        <span class="meta">${s.rival_line(r.n, r.ahead)}</span><span class="go" aria-hidden="true">→</span></a></li>`).join("")}
    </ul>
  </section>`;
}

export function athleteView(lang: Lang, a: Athlete, head = "") {
  const s = t(lang);
  const scale = scaleOf(a);
  const pts = seasons(a, scale);
  const chart = pts.length >= 2
    ? seriesChart([{ label: a.name, cls: a.gender.toLowerCase(), pts }], { name: s.athlete_chart, fmt: v => String(Math.round(v)), narrow: true })
    : "";
  return `
    <section class="who-head">
      ${header(lang, a)}
      <h1>${esc(a.name)}</h1>
      ${a.homonyms ? `<p class="warn">${s.homonyms}</p>` : ""}
      ${head}
    </section>
    ${kpis(lang, a, scale)}
    ${chart ? `<section class="card"><h2>${s.athlete_chart}</h2><p class="muted sub">${s.athlete_chart_sub(SOURCES[scale])}</p>${chart}</section>` : ""}
    <section class="card">
      <h2>${s.athlete_results}</h2>
      ${resultsTable(lang, a)}
    </section>
    ${rivalsList(lang, a)}
    <p class="muted note">${s.athlete_note}</p>`;
}

// Head-to-head: the editions both finished. Same gender: the better place; otherwise the faster time.
export function sharedRaces(a: Athlete, b: Athlete) {
  const mine = new Map(a.results.map(r => [`${r.race}|${r.year}`, r]));
  const out: { ra: AthleteResult; rb: AthleteResult; winner: "a" | "b" | null; gap: number | null }[] = [];
  for (const rb of b.results) {
    const ra = mine.get(`${rb.race}|${rb.year}`);
    if (!ra) continue;
    const gap = ra.time_s != null && rb.time_s != null ? Math.abs(ra.time_s - rb.time_s) : null;
    let winner: "a" | "b" | null = null;
    if (a.gender === b.gender && ra.rank != null && rb.rank != null && ra.rank !== rb.rank) winner = ra.rank < rb.rank ? "a" : "b";
    else if (ra.time_s != null && rb.time_s != null && ra.time_s !== rb.time_s) winner = ra.time_s < rb.time_s ? "a" : "b";
    out.push({ ra, rb, winner, gap });
  }
  return out;
}

// Family name for tight spots: displayName puts it last ("Philemon Ombogo Kiriago" → "Kiriago").
export const lastName = (x: { name: string }) => x.name.split(" ").slice(-1)[0];

function fmtGap(lang: Lang, sec: number | null) {
  if (!sec) return "";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h} h ${String(m).padStart(2, "0")}`;
  if (m) return `${m} min ${String(s).padStart(2, "0")}`;
  return lang === "fr" ? `${s} s` : `${s}s`;
}

export function duelView(lang: Lang, a: Athlete, b: Athlete) {
  const s = t(lang);
  const shared = sharedRaces(a, b);
  const wa = shared.filter(x => x.winner === "a").length, wb = shared.filter(x => x.winner === "b").length;
  const sameGender = a.gender === b.gender;
  const scale = scaleOf(a, b);
  const pa = seasons(a, scale), pb = seasons(b, scale);
  const chart = sameGender && pa.length + pb.length >= 3
    ? seriesChart([{ label: a.name, cls: "c2", pts: pa }, { label: b.name, cls: "c3", pts: pb }], { name: s.duel_chart, fmt: v => String(Math.round(v)), narrow: true })
    : "";
  const side = (x: Athlete, wins: number, k: "a" | "b") => `
    <div class="side ${k}">
      <p class="eyebrow">${flag(x.nat)} ${esc(countryName(lang, x.nat))}</p>
      <h2><a href="${athletePath(lang, x.id)}">${esc(x.name)}</a></h2>
      <p class="tally num">${wins}</p>
      <p class="muted">${s.duel_tally}</p>
    </div>`;
  const row = ({ ra, rb, winner, gap }: (typeof shared)[number]) => {
    const cell = (r: AthleteResult, g: Gender, k: "a" | "b") =>
      `<td class="num ${winner === k ? "won" : ""}">${r.rank == null ? "–" : place(lang, r.rank, g)}<small>${fmtTime(r.time_s)}</small></td>`;
    const who = winner === "a" ? a : winner === "b" ? b : null;
    return `<tr>
      <td class="race"><a href="${racePath(lang, ra.race)}">${flag(ra.country)} ${esc(ra.name)} ${ra.year}</a>${who ? `<small class="ahead ${winner}">${esc(s.duel_ahead(lastName(who), fmtGap(lang, gap)))}</small>` : ""}</td>
      ${cell(ra, a.gender, "a")}${cell(rb, b.gender, "b")}
    </tr>`;
  };
  const short = (x: Athlete) => esc(lastName(x));
  return `
    <section class="duel-head">${side(a, wa, "a")}<p class="vs" aria-hidden="true">–</p>${side(b, wb, "b")}</section>
    <section class="card">
      <h2>${s.duel_common} <span class="count">${shared.length}</span></h2>
      ${shared.length ? `<p class="muted sub">${s.duel_common_sub}${sameGender ? "" : ` ${s.duel_by_time}`}</p>
      <div class="table-scroll"><table class="results duel-table">
        <thead><tr><th>${s.race}</th><th class="a">${short(a)}</th><th class="b">${short(b)}</th></tr></thead>
        <tbody>${shared.map(row).join("")}</tbody>
      </table></div>` : `<p class="muted">${s.duel_none}</p>`}
    </section>
    ${chart ? `<section class="card"><h2>${s.duel_chart}</h2><p class="muted sub">${s.duel_scales(SOURCES[scale])}</p>
      <p class="legend"><span class="c2">${esc(a.name)}</span> <span class="c3">${esc(b.name)}</span></p>${chart}</section>` : ""}
    <section class="pair">
      <div class="card"><h2 class="side-name a"><a href="${athletePath(lang, a.id)}">${esc(a.name)}</a></h2>${kpis(lang, a, scale)}</div>
      <div class="card"><h2 class="side-name b"><a href="${athletePath(lang, b.id)}">${esc(b.name)}</a></h2>${kpis(lang, b, scale)}</div>
    </section>`;
}

// Landing list: the runners with the most top 10s, one gender.
export function mostTop10(lang: Lang, entries: AthleteEntry[], g: Gender, n = 12) {
  const s = t(lang);
  return `<ol class="most">${entries.filter(e => e[2] === g).slice(0, n).map(e => `
    <li><a href="${athletePath(lang, e[0])}"><span class="who">${flag(e[3])} ${esc(e[1])}</span>
      <span class="num value">${e[5]}<small> ${s.top10.toLowerCase()}</small></span></a></li>`).join("")}</ol>`;
}

// Browser-side runner search box: same behaviour as the race search.
interface SearchOptions {
  lang: Lang;
  input: HTMLInputElement;
  list: HTMLUListElement;
  entries: () => AthleteEntry[] | null;
  exclude?: () => string[];
  onPick: (id: string) => void;
  limit?: number;
}

export function attachAthleteSearch({ lang, input, list, entries, exclude = () => [], onPick, limit = 8 }: SearchOptions) {
  const s = t(lang);
  let folded: [AthleteEntry, string][] | null = null;
  function show() {
    const all = entries();
    if (all && !folded) folded = all.map(e => [e, fold(e[1])]);
    const words = fold(input.value.trim()).split(/\s+/).filter(Boolean);
    const skip = exclude();
    const found = words.length && folded
      ? folded.filter(([e, f]) => !skip.includes(e[0]) && words.every(w => f.includes(w))).slice(0, limit).map(([e]) => e)
      : [];
    list.innerHTML = found.map((e, i) =>
      `<li role="option" data-pick="${e[0]}"${i === 0 ? ' aria-selected="true"' : ""}>${flag(e[3])} ${esc(e[1])} <small class="meta">${e[5]} top 10</small></li>`).join("")
      || (words.length && folded ? `<li class="none" aria-disabled="true">${s.athlete_none}</li>` : "");
    list.hidden = !list.innerHTML;
  }
  function pick(id: string) { input.value = ""; list.hidden = true; onPick(id); }
  input.addEventListener("input", show);
  input.addEventListener("keydown", e => {
    const items = [...list.querySelectorAll<HTMLElement>("li[data-pick]")];
    const cur = items.findIndex(li => li.getAttribute("aria-selected") === "true");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      const next = (cur + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      items.forEach((li, i) => li.setAttribute("aria-selected", String(i === next)));
    } else if (e.key === "Enter" && cur >= 0 && !list.hidden) {
      e.preventDefault();
      pick(items[cur].dataset.pick!);
    } else if (e.key === "Escape") list.hidden = true;
  });
  input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
  list.addEventListener("mousedown", e => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-pick]");
    if (!li) return;
    e.preventDefault();
    pick(li.dataset.pick!);
  });
  return { refresh: show };
}
