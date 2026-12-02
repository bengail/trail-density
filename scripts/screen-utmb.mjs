// One-off screening: RCI10 of candidate UTMB races (list in a JSON file) without touching the DB.
// Usage: node scripts/screen-utmb.mjs candidates.json
import fs from "node:fs/promises";
import { openSession, getUtmbToken } from "./lib/session.mjs";
import { fetchUtmbResults, parseUtmbResults } from "./lib/utmb.mjs";
import { assignGenderRanks, computeEditionStats } from "./lib/stats.mjs";

const cands = JSON.parse(await fs.readFile(process.argv[2], "utf8"));
const context = await openSession({ headless: true });
let token = null;
const getToken = async () => (token ??= await getUtmbToken(context));
try {
  for (const c of cands) {
    const cells = [];
    for (const y of c.years) {
      try {
        const { body } = await fetchUtmbResults(`${c.id}.x.${y}`, getToken);
        const res = assignGenderRanks(parseUtmbResults(body));
        const st = Object.fromEntries(computeEditionStats(res, "utmb").map(s => [s.gender, s]));
        const f = g => st[g]?.rci10 != null ? Math.round(st[g].rci10) : "–";
        cells.push(`${y} M${f("M")}/F${f("F")}`);
      } catch (e) { cells.push(`${y} ERR ${e.message}`); }
    }
    console.log(`${c.label} [${c.id}]\n   ${cells.join("  ")}`);
  }
} finally { await context.close(); }
