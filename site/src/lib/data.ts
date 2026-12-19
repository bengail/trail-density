// Build-time access to the JSON exported by `pnpm run export` (site/public/data).
// The same files are served to the browser under /data/.
import fs from "node:fs";
import path from "node:path";
import type { Athlete, AthleteEntry, Gender, Index, Performances, PlacementRace, Podiums, Race, RaceSummary, Scale } from "./types";
import { onScale } from "./rankings";
import { athleteFile } from "./shard";

const DATA_DIR = path.resolve("public/data");

let index: Index | null = null;
export function loadIndex(): Index {
  return (index ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, "index.json"), "utf8")));
}

export function loadRace(id: string): Race {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "races", `${id}.json`), "utf8"));
}

export function loadPodiums(): Podiums {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "canada-podiums.json"), "utf8"));
}

export function loadPerformances(year: number): Performances {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "performances", `${year}.json`), "utf8"));
}

export function loadPlacement(): PlacementRace[] {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "placement.json"), "utf8"));
}

// Rank of a race among peers, each taken at its latest edition with an RCI10 on this scale.
const latestOn = (race: RaceSummary, g: "M" | "F", scale: Scale) =>
  race.editions.map(e => onScale(e, scale, g)?.rci10).find((v): v is number => v != null) ?? null;
function rankAmong(race: RaceSummary, g: "M" | "F", scale: Scale, isPeer: (r: RaceSummary) => boolean) {
  const own = latestOn(race, g, scale);
  if (own == null) return null;
  const peers = loadIndex().races
    .filter(isPeer)
    .map(r => latestOn(r, g, scale))
    .filter((v): v is number => v != null)
    .sort((a, b) => b - a);
  return { rank: peers.indexOf(own) + 1, of: peers.length };
}

export function formatRank(race: RaceSummary, g: "M" | "F", scale: Scale) {
  return race.format ? rankAmong(race, g, scale, r => r.format === race.format) : null;
}

export function catalogRank(race: RaceSummary, g: "M" | "F", scale: Scale) {
  return rankAmong(race, g, scale, () => true);
}

// athletes.json and the grouped records of athletes/<n>.json (runner pages, head-to-heads).
let athletes: AthleteEntry[] | null = null;
export function loadAthletes(): AthleteEntry[] {
  return (athletes ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, "athletes.json"), "utf8")));
}

const shards = new Map<string, Record<string, Athlete>>();
export function loadAthlete(id: string): Athlete {
  const file = athleteFile(id);
  let records = shards.get(file);
  if (!records) shards.set(file, (records = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")) as Record<string, Athlete>));
  return records[id];
}

// Suggested head-to-heads: winners (several victories each) who met often, the closest and longest records first.
export function famousDuels(perGender = 3) {
  const entries = loadAthletes().filter(e => e[5] >= 8 && e[6] >= 4);
  const known = new Set(entries.map(e => e[0]));
  const pairs: { a: string; b: string; g: Gender; score: number }[] = [];
  for (const e of entries) {
    for (const r of loadAthlete(e[0]).rivals) {
      if (!known.has(r.id) || r.id < e[0] || r.n < 4) continue;
      pairs.push({ a: e[0], b: r.id, g: e[2], score: r.n + 2 * Math.min(r.ahead, r.n - r.ahead) });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  const pick = (g: Gender) => {
    const used = new Set<string>(), out: typeof pairs = [];
    for (const p of pairs.filter(p => p.g === g)) {
      if (used.has(p.a) || used.has(p.b)) continue;
      used.add(p.a); used.add(p.b); out.push(p);
      if (out.length === perGender) break;
    }
    return out;
  };
  return [...pick("F"), ...pick("M")].map(p => ({ a: loadAthlete(p.a), b: loadAthlete(p.b) }));
}
