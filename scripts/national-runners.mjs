// Best runners of a country on UTMB (official ranking by UTMB Index), with every scored race of each.
// UTMB drops the index of a runner without a scored race in the last 24 months, and the runner leaves that ranking.
// So runners of the country seen in the cached rankings of the catalog's races (data/raw/utmb), or in the previous
// list, are added without a rank when their best score of the last 36 months is worth the last place of the ranking.
//   node scripts/national-runners.mjs CA [--top 150] [--out file.json]      default: data/national/CA.json, which the
//   export turns into the Canada page's runner list (then: pnpm run export)
// Cached per day in data/raw/utmb-runners/.
import { parseArgs } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { openSession, getUtmbToken } from "./lib/session.mjs";
import { cached } from "./lib/cache.mjs";
const { values: o, positionals: [nat] } = parseArgs({ allowPositionals: true, options: { top: { type: "string", default: "150" }, out: { type: "string" } } });
if (!/^[A-Z]{2}$/.test(nat ?? "")) { console.error("Usage: node scripts/national-runners.mjs CA [--top 150] [--out file.json]"); process.exit(1); }
o.out ??= `data/national/${nat}.json`;
const day = new Date().toLocaleDateString("sv"), top = Number(o.top), t0 = Date.now();
const ctx = await openSession({ headless: true });
let token; try { token = await getUtmbToken(ctx); } finally { await ctx.close(); }
if (!token) throw new Error("UTMB_LOGIN_REQUIRED");
let next = 0;
async function api(path, params) {
  for (let attempt = 1; ; attempt++) {
    const at = Math.max(Date.now(), next); next = at + 150;
    await new Promise(r => setTimeout(r, at - Date.now()));
    const r = await fetch(`https://api.utmb.world/${path}?${new URLSearchParams({ lang: "en", ...params })}`, { headers: {
      accept: "application/json", origin: "https://utmb.world", referer: "https://utmb.world/", "x-tenant-id": "worldseries", authorization: `Bearer ${token}` } });
    if (r.ok) return r.json();
    if (r.status < 500 && r.status !== 429 || attempt >= 6) throw new Error(`${path} HTTP ${r.status}`);
    next = Math.max(next, Date.now() + 3000 * attempt);
  }
}
const runners = [];
for (const sex of ["H", "F"]) {
  const list = [];
  while (list.length < top) {
    const d = await api("search/runners", { category: "general", sex, nationality: nat, limit: Math.min(50, top - list.length), offset: list.length });
    if (!d.runners.length) break;
    list.push(...d.runners);
  }
  list.forEach((r, i) => runners.push({ rank: i + 1, sex, name: r.fullname, uri: r.uri, index: r.ip, age: r.ageGroup }));
}
const since = `${Number(day.slice(0, 4)) - 3}${day.slice(4)}`;                                    // 36 months, as the Canada page
const floor = Object.fromEntries(["H", "F"].map(sex => [sex, runners.filter(r => r.sex === sex).at(-1)?.index ?? Infinity]));
runners.push(...await unranked());
const queue = [...runners];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let r; (r = queue.shift()); ) {
    const { body } = await cached("utmb-runners", `${r.uri}-${day}`, "json", async () => {
      const rows = [];
      for (;;) { const d = await api(`runners/${r.uri}/results`, { limit: 100, offset: rows.length }); rows.push(...d.results); if (d.results.length < 100) break; }
      return JSON.stringify(rows);
    });
    r.races = JSON.parse(body).filter(x => x.index > 0 && !x.isDnf).map(x => ({ date: x.dateIso, event: x.eventName.trim(), race: x.raceName.trim(), country: x.countryCode,
      km: Number(x.distance), dplus: x.elevationGain, time: x.time, place: x.rankGender, of: x.totalRankedGender, score: x.index, uri: x.uri }))
      .sort((a, b) => b.score - a.score);
  }
}));
const best = r => Math.max(0, ...r.races.filter(x => x.date >= since).map(x => x.score));
const kept = runners.filter(r => r.rank || best(r) >= floor[r.sex]);
await Promise.all([0, 1, 2, 3].map(async k => {
  for (const r of kept.filter(r => !r.rank).filter((_, i) => i % 4 === k))
    r.index = (await api(`runners/${r.uri}`, {})).performanceIndexes?.find(x => x.piCategory === "general")?.index || null;
}));
await fs.mkdir(path.dirname(o.out), { recursive: true });
await fs.writeFile(o.out, JSON.stringify({ nat, day, runners: kept }).replaceAll('{"rank":', '\n{"rank":'));   // one runner per line, for readable diffs
console.log(`${kept.length} runners (${kept.filter(r => !r.rank).length} outside the UTMB ranking), ${kept.reduce((s, r) => s + r.races.length, 0)} scored races, ${Math.round((Date.now() - t0) / 1000)} s`);

async function unranked() {
  const id = uri => uri.split(".")[0], ranked = new Set(runners.map(r => id(r.uri))), found = new Map();
  const add = r => { if (!ranked.has(id(r.uri))) found.set(id(r.uri), { rank: null, ...r, index: null }); };
  try { for (const r of JSON.parse(await fs.readFile(o.out, "utf8")).runners) add({ sex: r.sex, name: r.name, uri: r.uri, age: r.age }); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const dir = "data/raw/utmb";
  for (const f of await fs.readdir(dir).catch(() => [])) {
    if (Number(/\.(\d{4})\./.exec(f)?.[1]) < Number(since.slice(0, 4))) continue;
    const raw = await fs.readFile(path.join(dir, f));
    for (const r of JSON.parse(f.endsWith(".gz") ? gunzipSync(raw) : raw).results ?? [])
      if (r.nationalityCode === nat && r.runnerUri && r.index >= floor[r.gender]) add({ sex: r.gender, name: r.fullname, uri: r.runnerUri, age: r.ageGroup });
  }
  return [...found.values()];
}
