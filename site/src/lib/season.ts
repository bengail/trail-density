// The season review (/fr/saison/<year>/): what one season of the catalog says, computed at build time.
// ITRA scale only, so every figure on the page compares with the others; UTMB-only editions are left out.
import { loadAthletes, loadAthlete, loadIndex, loadRace } from "./data";
import { rank, onScale, defaultSeason, MIN_SEASON_RACES, type Row } from "./rankings";
import { STABLE_RCI } from "./verdict";
import type { Athlete, AthleteResult, Gender, RaceSummary } from "./types";

export const GENDERS: Gender[] = ["F", "M"];
const WORLD = 900, ELITE = 850, STRONG = 750;
const MOVERS = 5;                    // risers and fallers shown per gender
const CLOSE_MIN_RCI = 800;           // close finishes only count on strong fields
const LISTED = 5;

// Seasons with enough races on ITRA to be worth a review, newest first.
export function reviewSeasons(races: RaceSummary[] = loadIndex().races) {
  const count = new Map<number, number>();
  for (const r of races) for (const e of r.editions) {
    if (GENDERS.some(g => onScale(e, "itra", g)?.rci10 != null)) count.set(e.year, (count.get(e.year) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= MIN_SEASON_RACES).map(([y]) => y).sort((a, b) => b - a);
}
export const latestReviewSeason = () => defaultSeason(loadIndex().races, "itra");

let athletes: Athlete[] | null = null;
const allAthletes = () => (athletes ??= loadAthletes().map(e => loadAthlete(e[0])));

export interface Performance { a: Athlete; r: AthleteResult }
export interface Champion { a: Athlete; wins: AthleteResult[] }
export interface Duel { a: Athlete; b: Athlete; n: number; wa: number; wb: number; races: string[] }
export interface CloseFinish { race: RaceSummary; g: Gender; gap: number; first: { name: string; athlete: string | null; nat: string | null }; second: { name: string; athlete: string | null; nat: string | null } }

export interface Season {
  year: number;
  races: number;                                        // races held this season with an ITRA RCI10
  world: Record<Gender, number>; worldPrev: Record<Gender, number> | null;
  top: Record<Gender, Row[]>;
  up: Record<Gender, Row[]>; down: Record<Gender, Row[]>;
  performances: Record<Gender, Performance[]>;
  champions: Record<Gender, Champion[]>;
  duels: Duel[];
  close: CloseFinish[];
  canada: Record<Gender, Row | null>;
}

const byGender = <T>(f: (g: Gender) => T) => ({ F: f("F"), M: f("M") }) as Record<Gender, T>;

export function season(year: number): Season {
  const races = loadIndex().races;
  const top = byGender(g => rank(races, g, year, "all", "itra"));
  const count = (rows: Row[]) => rows.filter(r => r.rci10 >= WORLD).length;
  const prevYear = reviewSeasons(races).find(y => y < year);
  // Only fields that were strong before or after: a regional race swinging from 560 to 700 says little about the season.
  const moved = (g: Gender) => top[g].filter(r => r.delta != null && Math.abs(r.delta) >= STABLE_RCI && Math.max(r.rci10, r.prev!.rci10) >= STRONG);

  // Individual results of the season, from the runner files (every top 10 finisher of a catalog race).
  const results = allAthletes().flatMap(a => a.results.filter(r => r.year === year).map(r => ({ a, r })));
  const performances = byGender(g => results.filter(x => x.a.gender === g && x.r.itra != null)
    .sort((x, y) => y.r.itra! - x.r.itra!)
    .filter((x, i, all) => all.findIndex(o => o.a.id === x.a.id) === i)      // one line per runner: their best
    .slice(0, LISTED));
  const champions = byGender(g => {
    const wins = new Map<string, Champion>();
    for (const x of results) {
      if (x.a.gender !== g || x.r.rank !== 1 || (x.r.rci10 ?? 0) < ELITE) continue;
      (wins.get(x.a.id) ?? wins.set(x.a.id, { a: x.a, wins: [] }).get(x.a.id)!).wins.push(x.r);
    }
    const strength = (c: Champion) => c.wins.reduce((s, r) => s + r.rci10!, 0);
    return [...wins.values()].sort((x, y) => y.wins.length - x.wins.length || strength(y) - strength(x)).slice(0, LISTED);
  });

  // Head-to-heads of the season: same gender, both ranked, met at least twice; most meetings, then the closest.
  const byEdition = new Map<string, Performance[]>();          // one season: race + gender is one result list
  for (const x of results) {
    if (x.r.rank == null) continue;
    const k = `${x.r.race}|${x.a.gender}`;
    (byEdition.get(k) ?? byEdition.set(k, []).get(k)!).push(x);
  }
  const pairs = new Map<string, Duel>();
  for (const list of byEdition.values()) {
    const top10 = list.filter(x => x.r.rank! <= 10);
    for (let i = 0; i < top10.length; i++) for (let j = i + 1; j < top10.length; j++) {
      const [x, y] = top10[i].a.id < top10[j].a.id ? [top10[i], top10[j]] : [top10[j], top10[i]];
      const d = pairs.get(`${x.a.id}|${y.a.id}`) ?? pairs.set(`${x.a.id}|${y.a.id}`, { a: x.a, b: y.a, n: 0, wa: 0, wb: 0, races: [] }).get(`${x.a.id}|${y.a.id}`)!;
      d.n++; d.races.push(x.r.name);
      if (x.r.rank! < y.r.rank!) d.wa++; else d.wb++;
    }
  }
  const duels = [...pairs.values()].filter(d => d.n >= 2)
    .map(d => (d.wb > d.wa ? { ...d, a: d.b, b: d.a, wa: d.wb, wb: d.wa } : d))
    .sort((x, y) => y.n - x.n || (x.wa - x.wb) - (y.wa - y.wb))
    .slice(0, 6);

  // Closest wins on strong fields: gap between 1st and 2nd, primary source of the edition.
  const close: CloseFinish[] = [];
  const names = new Map(loadAthletes().map(e => [e[0], e[1]]));      // the runner page's name, not the source's spelling
  for (const summary of races) {
    const e = summary.editions.find(e => e.year === year);
    if (!e || !GENDERS.some(g => (e[g]?.rci10 ?? 0) >= CLOSE_MIN_RCI)) continue;
    const ed = loadRace(summary.id).editions.find(x => x.year === year)!;
    for (const g of GENDERS) {
      const b = ed[g];
      const [p1, p2] = b?.top10 ?? [];
      if (!b || (b.rci10 ?? 0) < CLOSE_MIN_RCI || p1?.time_s == null || p2?.time_s == null) continue;
      const who = (p: typeof p1) => ({ name: (p.athlete && names.get(p.athlete)) || p.name, athlete: p.athlete ?? null, nat: p.nat });
      close.push({ race: summary, g, gap: p2.time_s - p1.time_s, first: who(p1), second: who(p2) });
    }
  }
  close.sort((x, y) => x.gap - y.gap);

  return {
    year,
    races: new Set([...top.F, ...top.M].map(r => r.race.id)).size,
    world: byGender(g => count(top[g])),
    worldPrev: prevYear ? byGender(g => count(rank(races, g, prevYear, "all", "itra"))) : null,
    top,
    up: byGender(g => moved(g).filter(r => r.delta! > 0).sort((a, b) => b.delta! - a.delta!).slice(0, MOVERS)),
    down: byGender(g => moved(g).filter(r => r.delta! < 0).sort((a, b) => a.delta! - b.delta!).slice(0, MOVERS)),
    performances, champions, duels,
    close: close.slice(0, LISTED),
    canada: byGender(g => top[g].find(r => r.race.country === "CA") ?? null),
  };
}
