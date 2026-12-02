// Exports the v2 database to static JSON for the public site (site/public/data/), so visitors never query Supabase.
//
//   pnpm run export
//
//   site/public/data/index.json          every race + a per-edition RCI summary (home, rankings, compare, search)
//   site/public/data/races/<race>.json   one race in full: per edition, source and gender, RCI levels,
//                                 density curve, index histogram, depth counts and top 10
//   site/public/data/placement.json      every finisher's score at each race's latest complete edition, for "Et moi ?"
//
// Each edition has a primary source (ITRA, else UTMB, else legacy) whose blocks are also copied to edition.M / .F;
// every available source is under edition.sources. Charts and depth counts use the normalized index
// (women's scores on the men's scale, as for RCI); the top 10 shows the raw index as published.
import fs from "node:fs/promises";
import path from "node:path";
import { connect } from "./lib/db.mjs";
import { normalize } from "./lib/stats.mjs";
import { loadCatalog } from "./lib/catalog.mjs";

const OUT = path.resolve("site/public/data");
const SOURCE_PRIORITY = ["itra", "utmb", "legacy"];
const HIST = { start: 300, step: 20, bins: 33 };          // 300–960; lower scores go to the first bin, higher to the last
const DEPTH_THRESHOLDS = [800, 750, 700, 650];
const MIN_FOR_RCI10 = 10;
const PLACEMENT_SCALES = ["itra", "utmb"];                // legacy lists are cut at 249 rows, so places would be wrong

// Regions (e.g. QC) live in the catalog only, not in the database.
const regionByEvent = new Map((await loadCatalog()).events.map(ev => [ev.id, ev.region]));

const sql = connect();
try {
  // Reading every result row outgrew Supabase's default statement timeout (Dec 2026); lift it for this session.
  await sql`SET statement_timeout = 0`;
  const editions = await sql`SELECT * FROM v2.edition_overview ORDER BY race_id, year DESC`;
  const sets = await sql`SELECT id, edition_id, source, n_results, warnings FROM v2.result_sets`;
  const stats = await sql`SELECT * FROM v2.edition_stats`;

  // Primary result set per edition.
  const primary = new Map();
  for (const s of sets) {
    const cur = primary.get(s.edition_id);
    if (!cur || SOURCE_PRIORITY.indexOf(s.source) < SOURCE_PRIORITY.indexOf(cur.source)) primary.set(s.edition_id, s);
  }
  const results = await sql`
    SELECT result_set_id, rank, gender_rank, gender, index, runner, nationality, time_s
    FROM v2.results ORDER BY result_set_id, gender, gender_rank`;
  for (const r of results) r.index = Number(r.index);         // numeric columns come back as strings
  const resultsBySet = groupBy(results, r => r.result_set_id);
  const setsByEdition = groupBy(sets, s => s.edition_id);
  const statsByKey = new Map(stats.map(s => [`${s.edition_id}|${s.source}|${s.gender}`, s]));

  const races = new Map();
  const placement = new Map();
  for (const e of editions) {
    const main = primary.get(e.edition_id);
    if (!main) continue;
    const race = races.get(e.race_id) ?? races.set(e.race_id, {
      id: e.race_id, name: e.race_name, event: { id: e.event_id, name: e.event_name }, country: e.country?.trim() ?? null,
      region: regionByEvent.get(e.event_id) ?? null,
      discipline: e.discipline, format: e.format, distance_km: num(e.distance_km), elevation_gain: e.elevation_gain,
      series: [], sources: [], editions: [],
    }).get(e.race_id);
    for (const s of e.series ?? []) if (!race.series.includes(s)) race.series.push(s);

    const edition = {
      year: e.year, date: e.date, distance_km: num(e.distance_km), elevation_gain: e.elevation_gain, series: e.series ?? [],
      source: main.source, sources: {},
    };
    for (const set of setsByEdition.get(e.edition_id).sort((a, b) => SOURCE_PRIORITY.indexOf(a.source) - SOURCE_PRIORITY.indexOf(b.source))) {
      const field = resultsBySet.get(set.id) ?? [];
      const block = { warnings: set.warnings ?? [] };
      for (const g of ["M", "F"]) {
        const st = statsByKey.get(`${e.edition_id}|${set.source}|${g}`);
        if (st) block[g] = genderBlock(st, field.filter(r => r.gender === g));
      }
      edition.sources[set.source] = block;
      if (!race.sources.includes(set.source)) race.sources.push(set.source);
      // Editions come newest first, so the first complete one of each scale is the latest.
      const scales = placement.get(e.race_id) ?? placement.set(e.race_id, {}).get(e.race_id);
      if (PLACEMENT_SCALES.includes(set.source) && !scales[set.source] && !isPartial(set)) {
        scales[set.source] = placementBlock(e.year, field);
      }
    }
    edition.M = edition.sources[main.source].M;
    edition.F = edition.sources[main.source].F;
    race.editions.push(edition);
  }
  for (const race of races.values()) race.sources.sort((a, b) => SOURCE_PRIORITY.indexOf(a) - SOURCE_PRIORITY.indexOf(b));

  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(path.join(OUT, "races"), { recursive: true });
  let bytes = 0;
  for (const race of races.values()) bytes += await write(`races/${race.id}.json`, race);
  const index = {
    generated_at: new Date().toISOString(),
    races: [...races.values()].map(({ editions, ...race }) => ({
      ...race,
      editions: editions.map(ed => ({
        year: ed.year, source: ed.source,
        M: ed.M ? summary(ed.M) : null,
        F: ed.F ? summary(ed.F) : null,
        // Rankings on one scale: ITRA (the archive is ITRA scores too) or UTMB.
        scales: Object.fromEntries(Object.entries({ itra: ed.sources.itra ?? ed.sources.legacy, utmb: ed.sources.utmb })
          .filter(([, b]) => b && (b.M || b.F))
          .map(([k, b]) => [k, { M: b.M ? summary(b.M) : null, F: b.F ? summary(b.F) : null }])),
      })),
    })),
  };
  bytes += await write("index.json", index);
  bytes += await write("placement.json", [...races.values()].map(r => ({
    id: r.id, name: r.name, country: r.country, format: r.format, scales: placement.get(r.id),
  })));
  console.log(`${races.size} races, ${editions.length} editions → site/public/data (${Math.round(bytes / 1024)} KB)`);
} finally {
  await sql.end();
}

function isPartial(set) {
  return (set.warnings ?? []).some(w => w.includes("partial results"));
}

// Scores as published, best first and delta-encoded ([best, gap to the next, …]): races keep a few thousand of them.
function placementBlock(year, field) {
  const block = { year };
  for (const g of ["M", "F"]) {
    const scores = field.filter(r => r.gender === g).map(r => Math.round(r.index)).sort((a, b) => b - a);
    if (scores.length >= MIN_FOR_RCI10) block[g] = scores.map((v, i) => (i ? scores[i - 1] - v : v));
  }
  return block;
}

function genderBlock(st, field) {
  const norm = v => Math.round(normalize(v, st.normalization));
  const scores = field.map(r => norm(r.index));
  const hist = new Array(HIST.bins).fill(0);
  for (const v of scores) hist[Math.min(HIST.bins - 1, Math.max(0, Math.floor((v - HIST.start) / HIST.step)))]++;
  const top = field.slice(0, 10);
  return {
    n: st.n_finishers,
    normalization: st.normalization,
    rci3: num(st.rci3), rci5: num(st.rci5), rci10: rci10(st), rci20: num(st.rci20),
    top_stats: topStats(st),
    curve: st.top_scores.map(v => norm(Number(v))),          // normalized index of the top 50, by gender rank
    hist: { ...HIST, counts: hist },
    depth: Object.fromEntries(DEPTH_THRESHOLDS.map(t => [t, scores.filter(v => v >= t).length])),
    gap_1_10: top.length === 10 ? scores[0] - scores[9] : null,
    top10: top.map(r => ({ rank: r.gender_rank, overall: r.rank, name: r.runner, nat: r.nationality?.trim() ?? null, index: r.index, time_s: r.time_s })),
  };
}

// Per-gender figures kept in index.json (rankings, MCP server) — the rest is in races/<id>.json.
function summary(b) {
  return { n: b.n, rci3: b.rci3, rci10: b.rci10, rci20: b.rci20, mean10: b.top_stats[10]?.mean ?? null, median10: b.top_stats[10]?.median ?? null };
}

// Mean, median and spread of the normalized top N, for N = 10 and 20 (only when the field is that large).
function topStats(st) {
  const scores = st.top_scores.map(v => normalize(Number(v), st.normalization));
  const r = v => Math.round(v * 10) / 10;
  return Object.fromEntries([10, 20].filter(n => scores.length >= n).map(n => {
    const xs = scores.slice(0, n), sorted = [...xs].sort((a, b) => a - b);
    const mean = xs.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    return [n, { mean: r(mean), median: r((sorted[n / 2 - 1] + sorted[n / 2]) / 2), sd: r(sd) }];
  }));
}

function rci10(st) {
  return st && st.n_finishers >= MIN_FOR_RCI10 ? num(st.rci10) : null;
}

function num(v) {
  return v == null ? null : Number(v);
}

function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) (m.get(key(r)) ?? m.set(key(r), []).get(key(r))).push(r);
  return m;
}

async function write(rel, data) {
  const body = JSON.stringify(data);
  await fs.writeFile(path.join(OUT, rel), body);
  return body.length;
}
