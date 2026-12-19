// Best runners of a country on UTMB (official ranking by UTMB Index), with every scored race of each.
//   node scripts/national-runners.mjs CA [--top 150] [--out file.json]      default: data/national/CA.json, which the
//   export turns into the Canada page's runner list (then: pnpm run export)
// Cached per day in data/raw/utmb-runners/.
import { parseArgs } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { openSession, getUtmbToken } from "./lib/session.mjs";
import { cached } from "./lib/cache.mjs";
const { values: o, positionals: [nat] } = parseArgs({ allowPositionals: true, options: { top: { type: "string", default: "150" }, out: { type: "string" } } });
if (!/^[A-Z]{2}$/.test(nat ?? "")) { console.error("Usage: node scripts/national-runners.mjs CA [--top 150] [--out file.json]"); process.exit(1); }
o.out ??= `data/national/${nat}.json`;
const day = new Date().toISOString().slice(0, 10), top = Number(o.top), t0 = Date.now();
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
await fs.mkdir(path.dirname(o.out), { recursive: true });
await fs.writeFile(o.out, JSON.stringify({ nat, day, runners }).replaceAll('{"rank":', '\n{"rank":'));   // one runner per line, for readable diffs
console.log(`${runners.length} runners, ${runners.reduce((s, r) => s + r.races.length, 0)} scored races, ${Math.round((Date.now() - t0) / 1000)} s`);
