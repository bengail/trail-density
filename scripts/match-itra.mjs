// Finds the ITRA pages of catalog races that only have UTMB results, and writes them in the catalog.
// Event and race names differ between the two sites, so a page is accepted only when its first finishers
// are the same people (or have the same times) as in the UTMB results of the same edition.
//   node scripts/match-itra.mjs [race-or-event …] [--country IT,ES] [--from 2021] [--latest] [--dry-run]
// --latest: only the newest edition of each race (few pages, when ITRA is close to asking for a human check).
// Pages and searches are cached: a second run resumes. Then: pnpm run import <races> --source itra
import { parseArgs } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { openSession, saveSessionCookies, ITRA_DELAY_MS } from "./lib/session.mjs";
import { searchItra, parseResultsPageInfo, nameTokens } from "./lib/itra-discover.mjs";
import { fetchItraResults, parseItraResults } from "./lib/itra.mjs";
import { fetchUtmbResults, parseUtmbResults } from "./lib/utmb.mjs";
import { cached } from "./lib/cache.mjs";
import { CATALOG_DIR, loadCatalog } from "./lib/catalog.mjs";

const { values: o, positionals: only } = parseArgs({ allowPositionals: true, options: {
  country: { type: "string" }, from: { type: "string", default: "2021" }, "dry-run": { type: "boolean" }, latest: { type: "boolean" } } });
const countries = o.country?.split(","), firstYear = Number(o.from), MIN_SAME = 0.6;
const { events } = await loadCatalog();
const used = new Set(events.flatMap(e => e.races.flatMap(r => r.editions.map(x => idOf(x.itra_url)).filter(Boolean))));
const todo = events.filter(e => !countries || countries.includes(e.country))
  .map(e => ({ ...e, races: e.races.filter(r => (!only.length || only.includes(e.id) || only.includes(r.id)) &&
    r.editions.some(x => x.utmb_uri) && !r.editions.some(x => x.itra_url)) }))
  .filter(e => e.races.length);
console.log(`${todo.reduce((n, e) => n + e.races.length, 0)} races in ${todo.length} events`);

function idOf(url) { return url?.match(/\/(\d+)$/)?.[1]; }
let browser = null;
const getContext = () => (browser ??= openSession());
const sleep = ms => new Promise(r => setTimeout(r, ms));

const people = new Map();
async function utmbOf(edition) {
  if (!people.has(edition.id)) people.set(edition.id, parseUtmbResults((await fetchUtmbResults(edition.utmb_uri, () => null)).body));
  return people.get(edition.id);
}
const key = name => [...nameTokens(name ?? "", { keepNoise: true })].sort().join(" ");
function same(itra, utmb) {
  const top = [...itra].sort((a, b) => a.rank - b.rank).slice(0, 30);
  if (top.length < 5) return 0;
  const names = new Set(utmb.map(r => key(r.runner)).filter(Boolean));
  const byName = top.filter(r => names.has(key(r.runner))).length;
  const byTime = top.filter(r => r.time_s && utmb.some(u => Math.abs(u.rank - r.rank) <= 3 && Math.abs(u.time_s - r.time_s) <= 1)).length;
  return Math.max(byName, byTime) / top.length;
}
async function page(url) {
  try {
    const raw = await fetchItraResults(url, getContext);
    if (!raw.cached) await sleep(ITRA_DELAY_MS);
    return { html: raw.body, rows: parseItraResults(raw.body) };
  } catch (e) {
    if (e.message === "ITRA_LOGIN_REQUIRED" || e.message === "ITRA_CAPTCHA") throw e;
    return null;
  }
}
async function search(terms) {
  const { body } = await cached("itra-search", `${firstYear}-${[...nameTokens(terms, { keepNoise: true })].join("-")}`, "json", async () => {
    const found = await searchItra(await getContext(), terms, { from: `01-01-${firstYear}` });
    await sleep(ITRA_DELAY_MS);
    return JSON.stringify(found);
  });
  return JSON.parse(body);
}
// The search wants words of the ITRA name: try the event's rarest-looking words one by one, longest first.
const COMMON = new Set(["ultra", "trail", "race", "skyrace", "marathon", "mountain", "running", "international", "maraton", "marato", "utmb", "classic", "half", "challenge", "festival", "trails", "run", "cursa", "carrera", "hoka", "vertical",
  "desafio", "endurance", "winter", "silver", "courses", "corsa", "muntanya", "montana", "gran", "grande", "tour", "terra", "vuelta", "tower", "peak", "north", "south", "mont", "monte"]);
function queries(event) {
  const words = new Set();
  for (const name of [event.name, ...event.races.map(r => r.name)])
    for (const w of name.split(/[\s,()/–-]+/)) if (w.length > 3 && !/\d/.test(w) && !COMMON.has(key(w))) words.add(w);
  return [...words].sort((a, b) => b.length - a.length).slice(0, 4);
}

const found = new Map();     // race id → Map(year → url)
const missing = [];
const t0 = Date.now();
try {
  for (const event of todo) {
    let open = [...event.races];
    const tried = new Set();
    for (const q of queries(event)) {
      if (!open.length) break;
      let cards;
      // Card countries are unreliable (parsed next to the wrong event): the finishers decide, not the country.
      try { cards = await search(q); }
      catch (e) { if (e.message === "ITRA_CAPTCHA") throw e; console.log(`  search "${q}" ${e.message.split("\n")[0]}`); continue; }
      // Only events that share the most words with ours: a vague word ("desafio") brings unrelated ones.
      const ours = nameTokens([event.name, ...event.races.map(r => r.name)].join(" "), { keepNoise: true });
      const shared = c => [...nameTokens(c.name, { keepNoise: true })].filter(t => ours.has(t)).length;
      const best = Math.max(0, ...cards.map(shared));
      cards = cards.filter(c => best && shared(c) === best);
      for (const race of [...open]) {
        const near = cards.flatMap(c => c.distances).filter(d => d.km && Math.abs(d.km - race.distance_km) <= Math.max(3, .2 * race.distance_km))
          .sort((a, b) => Math.abs(a.km - race.distance_km) - Math.abs(b.km - race.distance_km)).slice(0, 5);
        // The search shows only some distances of an event: then enter by any of its pages, the other
        // races of that year are tried from there (a page already in the catalog is fine as a way in).
        if (!near.length) near.push(...cards.slice(0, 2).map(c => c.distances[0]));
        for (const d of near) {
          if (tried.has(race.id + d.url)) continue;          // a page already used is refused in follow(), not as a way in
          tried.add(race.id + d.url);
          const years = await follow(race, d.url);
          if (!years.size) continue;
          found.set(race.id, years); open = open.filter(r => r !== race);
          break;
        }
      }
    }
    for (const r of event.races) {
      const y = found.get(r.id);
      if (!y) missing.push(`${event.id}/${r.id}`);
      console.log(`${y ? "✓" : "✗"} ${r.id.padEnd(38)} ${y ? `${y.size}/${r.editions.length}  ${[...y.keys()].sort().join(" ")}` : "not found"}`);
    }
    if (!o["dry-run"]) await write(event);
  }
} catch (e) {
  if (e.message !== "ITRA_CAPTCHA" && e.message !== "ITRA_LOGIN_REQUIRED") throw e;
  console.log(`\nSTOPPED: ${e.message}. Wait, or run pnpm run login --manual, then run the same command again: it resumes.`);
  process.exitCode = 1;
} finally {
  const c = await browser;
  if (c) { await saveSessionCookies(c).catch(() => {}); await c.close().catch(() => {}); }
}
console.log(`\n${found.size} races matched, ${[...found.values()].reduce((n, y) => n + y.size, 0)} editions, ${missing.length} not found, ${Math.round((Date.now() - t0) / 1000)} s`);
if (missing.length) console.log(missing.join("\n"));

// From one ITRA page: every edition of the race whose finishers match.
async function follow(race, url) {
  const years = new Map(), first = await page(url);
  if (!first) return years;
  const info = parseResultsPageInfo(first.html, url);
  const slug = url.match(/\/RaceResults\/([^/]+)\//)[1];
  const targets = [{ year: info.year, url, got: first, siblings: info.siblings }];
  for (const e of info.editions) if (e.year !== info.year) targets.push({ year: e.year, url: `https://itra.run/Races/RaceResults/${slug}/${e.year}/${e.eventItraId}` });
  if (o.latest) {
    const newest = Math.max(...race.editions.filter(x => x.utmb_uri).map(x => x.year));
    targets.splice(0, targets.length, ...targets.filter(t => t.year === newest));
  }
  let misses = 0;
  for (const t of targets) {
    const edition = race.editions.find(x => x.year === t.year && x.utmb_uri);
    if (!edition) continue;
    const utmb = await utmbOf(edition);
    const ok = p => p && same(p.rows, utmb) >= MIN_SAME;
    const p = t.got ?? await page(t.url);
    const siblings = p ? parseResultsPageInfo(p.html, t.url).siblings : [];
    let hit = ok(p) ? siblings.find(s => s.itraId === Number(idOf(t.url))) ?? { url: t.url } : null;
    // Wrong distance: the right one is among the other races of that year's event.
    if (!hit) for (const s of siblings.filter(s => s.year === t.year && s.itraId !== Number(idOf(t.url)))) {
      const u = `https://itra.run/Races/RaceResults/${s.slug}/${s.year}/${s.itraId}`;
      const km = s.name.match(/(\d+(?:[.,]\d+)?)\s*k/i)?.[1];
      if (km && Math.abs(parseFloat(km) - race.distance_km) > .35 * race.distance_km) continue;
      if (ok(await page(u))) { hit = s; break; }
    }
    if (hit) {
      const u = hit.url ?? `https://itra.run/Races/RaceResults/${hit.slug}/${hit.year}/${hit.itraId}`;
      if (!used.has(idOf(u))) { years.set(t.year, u); used.add(idOf(u)); }
    } else if (p?.rows.length && ++misses >= 3 && !years.size) break;   // another race altogether (unscored pages do not count)
  }
  return years;
}

async function write(event) {
  const races = event.races.filter(r => found.get(r.id));
  if (!races.length) return;
  const file = path.join(CATALOG_DIR, `${event.id}.yaml`), doc = YAML.parseDocument(await fs.readFile(file, "utf8"));
  for (const r of races) for (const [y, u] of found.get(r.id)) {
    const ed = doc.getIn(["races", r.id, "editions", y]);
    ed.set("itra", u);
  }
  await fs.writeFile(file, doc.toString({ lineWidth: 0, flowCollectionPadding: false }));
}
