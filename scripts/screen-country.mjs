// Dry-run screening of a whole country on UTMB: latest edition of every race, RCI10 from the top of each
// gender only (one request per race, two or three above 1000 finishers). Writes nothing to the catalog or the DB.
//   node scripts/screen-country.mjs FR --min 700 [--from 2025-01-01] [--to 2026-12-31] [--out file.json]
// Race lists and tops are cached in data/raw/utmb-screen/, so a second run (or another --min) is instant.
import { parseArgs } from "node:util";
import fs from "node:fs/promises";
import { openSession, getUtmbToken, tokenExpiry } from "./lib/session.mjs";
import { cached } from "./lib/cache.mjs";
import { parseUtmbResults } from "./lib/utmb.mjs";
import { assignGenderRanks, computeEditionStats } from "./lib/stats.mjs";
import { loadCatalog } from "./lib/catalog.mjs";

const { values: o, positionals: [country] } = parseArgs({ allowPositionals: true, options: {
  min: { type: "string", default: "700" }, from: { type: "string" }, to: { type: "string" },
  out: { type: "string" }, refresh: { type: "boolean" } } });
if (!/^[A-Z]{2}$/.test(country ?? "")) { console.error("Usage: node scripts/screen-country.mjs FR --min 700"); process.exit(1); }
const min = Number(o.min), year = new Date().getFullYear();
const from = o.from ?? `${year - 1}-01-01`, to = o.to ?? `${year}-12-31`;
const PARALLEL = 4, GAP_MS = 150;            // at most ~6 requests/s overall
const t0 = Date.now();
let requests = 0, retries = 0, next = 0, token = null;

async function api(path, params) {
  for (let attempt = 1; ; attempt++) {
    const at = Math.max(Date.now(), next); next = at + GAP_MS;      // shared pacing for all workers
    await new Promise(r => setTimeout(r, at - Date.now()));
    requests++;
    const r = await fetch(`https://api.utmb.world/${path}?${new URLSearchParams({ lang: "en", ...params })}`, { headers: {
      accept: "application/json", origin: "https://utmb.world", referer: "https://utmb.world/", "x-tenant-id": "worldseries",
      ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    if (r.ok) return r.json();
    if (r.status < 500 && r.status !== 429 || attempt >= 6) throw new Error(`HTTP ${r.status}`);
    if (r.status === 429) next = Math.max(next, Date.now() + (Number(r.headers.get("retry-after")) || 60) * 1000);
    retries++; next = Math.max(next, Date.now() + 3000 * attempt);  // everyone slows down
  }
}

// 1. Every race of the country in the period (public search, no login).
const { body } = await cached("utmb-screen", `list-${country}-${from}-${to}`, "json", async () => {
  const all = [];
  for (let offset = 0, hits = 1; offset < hits; offset += 100) {
    const d = await api("search/races-qualifiers", { countryCodes: country, dateMin: from, dateMax: to, limit: 100, offset });
    hits = d.nbHits; all.push(...d.races);
    if (!d.races.length) break;
  }
  return JSON.stringify(all);
}, { refresh: o.refresh });
const listed = JSON.parse(body);
const solo = listed.filter(r => r.hasResults && r.uriResults && r.raceType !== "relay");

// 2. Latest edition of each race (the number before the first dot is the race's id across years).
const latest = new Map();
for (const r of solo) {
  const id = r.uriResults.split(".")[0], had = latest.get(id);
  if (!had || Date.parse(r.startDate) > Date.parse(had.startDate)) latest.set(id, r);
}
console.log(`${country} ${from} → ${to}: ${listed.length} listed, ${solo.length} solo with results, ${latest.size} distinct races`);

// UTMB_TOKEN lets another script that already holds the Chrome profile (ITRA import) share its session.
token = process.env.UTMB_TOKEN || null;
if (!token) {
  const ctx = await openSession({ headless: true });
  try { token = await getUtmbToken(ctx); } finally { await ctx.close(); }
}
const tokenEnd = token ? Math.min(tokenExpiry(token), Date.now() + 30 * 60e3) : 0;

// The search misses some published editions (UTMB 2026, Vauban 2026): ask for this year's one directly.
if (to >= `${year}-01-01`) {
  const { body: late } = await cached("utmb-screen", `late-${country}-${from}-${to}`, "json", async () => {
    const found = {}, todo = [...latest].filter(([, r]) => r.year < year);
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let t; (t = todo.shift()); ) {
        const uri = t[1].uriResults.replace(/\d{4}$/, year);
        const d = await api(`races/${uri}`, {}).catch(() => null);
        if (d?.results?.nbHits) found[t[0]] = { uri, distance: d.distance, elevationGain: d.elevationGain };
      }
    }));
    return JSON.stringify(found);
  }, { refresh: o.refresh });
  const found = Object.entries(JSON.parse(late));
  for (const [id, { uri, ...d }] of found) latest.set(id, { ...latest.get(id), ...d, uriResults: uri, year, startDate: `${year}` });
  console.log(`${found.length} editions of ${year} missing from the search, found directly`);
}

// 3. Top of each gender.
async function top(uri) {
  return cached("utmb-screen", uri, "json", async () => {
    const d = await api(`races/${uri}/results`, { limit: 1000, offset: 0 });
    if (!d.isLogged) throw new Error("UTMB_LOGIN_REQUIRED");
    const rows = d.results ?? [];
    if (d.nbHits > rows.length) for (const g of ["H", "F"]) {
      if (rows.filter(r => r.gender === g && r.index > 0).length >= 10) continue;
      rows.push(...((await api(`races/${uri}/results`, { limit: 25, offset: 0, gender: g })).results ?? []));
    }
    const seen = new Set();
    return JSON.stringify({ nbHits: d.nbHits, results: rows.filter(r => !seen.has(r.runnerUri) && seen.add(r.runnerUri)) });
  }, { refresh: o.refresh });
}
const queue = [...latest.values()], rows = [], failed = [];
let stop = null;
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let r; !stop && (r = queue.shift()); ) {
    if (token && Date.now() > tokenEnd - 60e3) { stop = "token about to expire, run again to resume"; break; }
    try {
      const data = await top(r.uriResults);
      const st = Object.fromEntries(computeEditionStats(assignGenderRanks(parseUtmbResults(data.body)), "utmb").map(s => [s.gender, s]));
      rows.push({ id: r.uriResults.split(".")[0], uri: r.uriResults, event: r.eventName.trim(), race: r.name.trim(), date: r.startDate, year: r.year,
        km: parseFloat(r.distance), dplus: r.elevationGain, place: r.startPlace, finishers: JSON.parse(data.body).nbHits,
        m: st.M?.rci10 ?? null, f: st.F?.rci10 ?? null, scored: !!(st.M || st.F) });
    } catch (e) {
      if (e.message === "UTMB_LOGIN_REQUIRED") stop = e.message;
      if (process.stdout.isTTY || failed.length < 3) console.log(`  ✗ ${r.uriResults} ${e.message}`);
      failed.push(`${r.uriResults} ${e.message}`);
      if (failed.length > 30) stop = "too many failures";
    }
  }
}));

const { events } = await loadCatalog();
const known = new Map(events.flatMap(e => e.races.flatMap(r => r.editions.filter(x => x.utmb_uri).map(x => [x.utmb_uri.split(".")[0], r.id]))));
for (const r of rows) r.catalog = known.get(r.id) ?? null;
const best = r => Math.max(r.m ?? 0, r.f ?? 0);
rows.sort((a, b) => best(b) - best(a));
const pass = rows.filter(r => best(r) >= min);
if (o.out) await fs.writeFile(o.out, JSON.stringify(rows, null, 1));
for (const r of pass) console.log(`${String(Math.round(r.m ?? 0) || "–").padStart(4)} ${String(Math.round(r.f ?? 0) || "–").padStart(4)}  ${r.year} ${String(r.km).padStart(6)} km ${String(r.finishers).padStart(5)}  ${r.event} — ${r.race}${r.catalog ? `  [${r.catalog}]` : ""}`);
console.log(`\n${pass.length} races with RCI10 ≥ ${min} (${pass.filter(r => !r.catalog).length} new) of ${rows.length} checked · ${rows.filter(r => !r.scored).length} without scores · ${failed.length} failed`);
console.log(`${requests} requests, ${retries} retries, ${Math.round((Date.now() - t0) / 1000)} s${stop ? ` · STOPPED: ${stop}` : ""}`);
if (failed.length) console.log(failed.slice(0, 10).join("\n"));
