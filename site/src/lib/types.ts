// Shapes of the JSON written by scripts/export.mjs.

export type Gender = "M" | "F";
export type Format = "vertical" | "short" | "medium" | "long" | "ultra" | null;

export interface Runner {
  rank: number;
  overall: number;
  name: string;
  nat: string | null;
  index: number;
  time_s: number | null;
  athlete: string | null;                          // athletes/<id>.json
}

export interface GenderBlock {
  n: number;
  normalization: string;
  rci3: number | null;
  rci5: number | null;
  rci10: number | null;
  rci20: number | null;
  top_stats: Partial<Record<10 | 20, { mean: number; median: number; sd: number }>>;  // normalized top N
  curve: number[];
  hist: { start: number; step: number; bins: number; counts: number[] };
  depth: Record<string, number>;
  gap_1_10: number | null;
  podium?: Podium;
  top10: Runner[];
}

export interface Edition {
  year: number;
  date: string | null;
  distance_km: number | null;
  elevation_gain: number | null;
  series: string[];
  source: Source;                                   // primary source, copied to M / F
  sources: Partial<Record<Source, SourceBlock>>;
  M?: GenderBlock;
  F?: GenderBlock;
}

export type Source = "itra" | "utmb" | "legacy";

export interface SourceBlock {
  warnings: string[];
  M?: GenderBlock;
  F?: GenderBlock;
}

interface RaceBase {
  id: string;
  name: string;
  event: { id: string; name: string };
  country: string | null;
  region: string | null;                            // e.g. QC, from the catalog
  discipline: string;
  format: Format;
  distance_km: number | null;
  elevation_gain: number | null;
  series: string[];
}

export interface Race extends RaceBase {
  sources: Source[];
  editions: Edition[];
}

export interface RaceSummary extends RaceBase {
  editions: {
    year: number; source: string; M: EditionSummary | null; F: EditionSummary | null;
    scales?: Partial<Record<Scale, { M: EditionSummary | null; F: EditionSummary | null }>>;
  }[];
}

export interface EditionSummary {
  n: number;
  rci3: number | null;
  rci5?: number | null;      // missing from index.json files exported before Dec 2026
  rci10: number | null;
  rci20: number | null;
  mean10: number | null;     // normalized top 10
  median10: number | null;
}

// The three best published scores of a field, best first: [name as published, score, athlete id or null].
export type Podium = [string, number, string | null][];
// canada-podiums.json: "race|year|scale|gender" → podium, Canadian editions only.
export type Podiums = Record<string, Podium>;

export interface Index {
  generated_at: string;
  races: RaceSummary[];
}

// placement.json: scores of the latest complete edition, best first and delta-encoded.
export interface PlacementRace {
  id: string;
  name: string;
  country: string | null;
  format: Format;
  scales: Partial<Record<Scale, { year: number } & Partial<Record<Gender, number[]>>>>;
}

export type Scale = "itra" | "utmb";
export type Metric = "rci5" | "rci10" | "rci20";

// athletes/<id>.json
export interface AthleteResult {
  race: string; year: number; name: string; country: string | null; format: Format;
  rank: number | null; time_s: number | null; itra: number | null; utmb: number | null;
  rci10: number | null; n: number | null;           // the field: RCI10 and finishers of the athlete's gender
}
export interface Rival { id: string; name: string; nat: string | null; n: number; ahead: number }
export interface Athlete {
  id: string; name: string; gender: Gender; nat: string | null; homonyms?: boolean;
  results: AthleteResult[];                         // newest first
  rivals: Rival[];
}
// athletes.json: one row per athlete, most top 10s first.
export type AthleteEntry = [id: string, name: string, gender: Gender, nat: string | null, starts: number, top10: number, wins: number];
// performances/<year>.json: results from a minimum score up (see PERFORMANCE_MIN in scripts/export.mjs), best first.
export type Performance = [name: string, nat: string | null, id: string, race: string, rank: number | null, itra: number | null, utmb: number | null];
export type Performances = Record<Gender, Performance[]>;
