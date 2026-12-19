// Athletes: every runner who finished in a top 10 (by gender) of a catalog race, with all their catalog results.
//
// Sources publish no shared runner id, only names, written differently ("KIRIAGO Philemon Ombogo" on ITRA,
// "Philemon KIRIAGO" on UTMB). A runner is identified by gender + nationality + the set of name words. Spellings of
// the same edition on two sources are joined when the finish time is identical and the names agree: same letters
// ("GRENFELLSHAW Luke" / "Luke GRENFELL-SHAW"), or the shorter name's words all in the longer one ("Philemon KIRIAGO"),
// the latter only when that holds in at least half the shorter name's races or in 3 of them, or "JEAN Philippe"
// would absorb a "Jean-Philippe PARRO" met once. Only top-10 runners get a page, so homonyms are rare; a name seen twice in one
// result list marks the athlete as possibly several people.
// ITRA masks some family names ("Pent I88 Remi"): such a row joins the other source's row with the same time
// and first name ("Remi BONNET"), takes that name, and never names the athlete; a masked runner found on no
// other source gets no page.
import { displayName } from "../../site/src/lib/names.ts";

const SOURCE_PRIORITY = ["itra", "legacy", "utmb"];

export const nameWords = s => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/\([^)]*\)|\*/g, " ").toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/[\s'-]+/).filter(Boolean);

const isAnonymous = runner => /anonym|unknown|^\s*$/i.test(runner ?? "");
const MASKED = /^Pent I\d{2}\s+(.+)$/i;
const maskedFirst = runner => runner?.match(MASKED)?.[1] ?? null;
const letters = words => words.join("").split("").sort().join("");

// "same" (same letters), "subset" (the shorter name's words all in the longer one) or null.
function nameMatch(a, b) {
  const wa = new Set(nameWords(a)), wb = new Set(nameWords(b));
  if (letters([...wa]) === letters([...wb])) return "same";
  const [small, big] = wa.size <= wb.size ? [wa, wb] : [wb, wa];
  return small.size >= 2 && [...small].every(w => big.has(w)) ? "subset" : null;
}

export const slug = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const push = (map, k, v) => (map.get(k) ?? map.set(k, []).get(k)).push(v);

// Spellings of one runner to join whatever the automatic matching says (catalog/athlete-aliases.yaml).
export async function loadAthleteAliases() {
  const { default: YAML } = await import("yaml");
  const fs = await import("node:fs/promises");
  const file = new URL("../../catalog/athlete-aliases.yaml", import.meta.url);
  const list = YAML.parse(await fs.readFile(file, "utf8")) || [];
  for (const a of list) if (!Array.isArray(a.names) || a.names.length < 2)
    throw new Error(`catalog/athlete-aliases.yaml: bad entry ${JSON.stringify(a)}`);
  return list.map(a => a.names.map(n => letters([...new Set(nameWords(n))])));   // "O'Dea" = "ODEA"
}

// rows: { edition_id, race_id, year, source, gender, gender_rank, rank, index, runner, nationality, time_s }
// aliases: from loadAthleteAliases(). Sets row.athlete on every row that belongs to an athlete.
export function buildAthletes(rows, aliases = []) {
  const parent = new Map();
  const find = k => { let p = parent.get(k) ?? k; if (p !== k) { p = find(p); parent.set(k, p); } return p; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };

  const named = rows.filter(r => r.gender && !isAnonymous(r.runner));
  const editionsOf = new Map();
  for (const r of named) {
    r.key = `${r.gender}|${r.nationality?.trim() ?? ""}|${[...new Set(nameWords(r.runner))].sort().join(" ")}`;
    (editionsOf.get(r.key) ?? editionsOf.set(r.key, new Set()).get(r.key)).add(r.edition_id);
  }

  // Join the sources of one edition: same gender, same time, compatible names.
  const sameFinish = new Map();
  for (const r of named) if (r.time_s) push(sameFinish, `${r.edition_id}|${r.gender}|${r.time_s}`, r);
  const subsetLinks = new Map();          // "short key\tlong key" → editions where both spellings finished together
  for (const group of sameFinish.values()) {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i], b = group[j];
      if (a.source === b.source || a.key === b.key) continue;
      const [ma, mb] = [maskedFirst(a.runner), maskedFirst(b.runner)];
      if (ma || mb) {
        const [masked, plain, first] = ma ? [a, b, ma] : [b, a, mb];
        // Row by row: one masked spelling ("Pent I78 Fabrice", FR) stands for many people, so its key is never joined.
        if (!(ma && mb) && nameWords(first).every(w => nameWords(plain.runner).includes(w))) masked.key = plain.key;
        continue;
      }
      const m = nameMatch(a.runner, b.runner);
      if (m === "same") union(a.key, b.key);
      else if (m === "subset") {
        const [short, long] = nameWords(a.runner).length <= nameWords(b.runner).length ? [a, b] : [b, a];
        const k = `${short.key}\t${long.key}`;
        (subsetLinks.get(k) ?? subsetLinks.set(k, new Set()).get(k)).add(a.edition_id);
      }
    }
  }
  for (const [k, eds] of subsetLinks) {
    const [short, long] = k.split("\t");
    if (eds.size >= 3 || eds.size * 2 >= editionsOf.get(short).size) union(short, long);
  }
  // Aliases: join the keys of every listed spelling, per gender and nationality.
  const aliasOf = new Map(aliases.flatMap((names, i) => names.map(w => [w, i])));
  const aliasFirst = new Map();
  for (const r of named) {
    const i = aliasOf.get(letters(r.key.split("|")[2].split(" ")));
    if (i === undefined) continue;
    const k = `${i}|${r.key.split("|").slice(0, 2).join("|")}`;
    if (aliasFirst.has(k)) union(r.key, aliasFirst.get(k)); else aliasFirst.set(k, r.key);
  }

  // Runners with at least one top 10, and all their rows.
  const top = new Set(named.filter(r => r.gender_rank && r.gender_rank <= 10).map(r => find(r.key)));
  const rowsOf = new Map();
  for (const r of named) { const c = find(r.key); if (top.has(c)) push(rowsOf, c, r); }
  for (const [c, rs] of rowsOf) if (rs.every(r => maskedFirst(r.runner))) rowsOf.delete(c);

  const athletes = [];
  const conflicts = [];
  const usedIds = new Set();
  // Most results first, so the best-known runner keeps the plain id when two share a name.
  for (const rs of [...rowsOf.values()].sort((a, b) => b.length - a.length)) {
    const { name, nat, results, homonyms } = record(rs, conflicts);

    let id = slug(name) || "runner";
    if (usedIds.has(id)) id = `${id}-${(nat ?? rs[0].gender).toLowerCase()}`;
    for (let n = 2; usedIds.has(id); n++) id = `${id.replace(/-\d+$/, "")}-${n}`;
    usedIds.add(id);

    const athlete = { id, name, gender: rs[0].gender, nat, results };
    if (homonyms) athlete.homonyms = true;
    for (const r of rs) {
      r.athlete = id;
      if (maskedFirst(r.runner)) r.runner = name;      // the top 10 tables show the real name
    }
    athletes.push(athlete);
  }

  // Everyone else (never in a top 10), for the runner rankings: no page, so no id.
  const otherRows = new Map();
  for (const r of named) if (!r.athlete && !maskedFirst(r.runner)) push(otherRows, find(r.key), r);
  const others = [...otherRows.values()].map(rs => {
    const { name, nat, results } = record(rs);
    return { name, gender: rs[0].gender, nat, results };
  });
  return { athletes, others, conflicts };
}

// One runner's rows → display name, nationality and one result per edition, newest first.
function record(rs, conflicts = null) {
  // One row per edition and source: a second one is a homonym in the same race.
  const bySet = new Map();
  for (const r of rs) {
    const k = `${r.edition_id}|${r.source}`;
    const cur = bySet.get(k);
    if (!cur) bySet.set(k, r);
    else {
      conflicts?.push(`${r.edition_id} [${r.source}] ${r.runner} / ${cur.runner}`);
      if ((r.gender_rank ?? 1e9) < (cur.gender_rank ?? 1e9)) bySet.set(k, r);
    }
  }
  const byEdition = new Map();
  for (const r of bySet.values()) push(byEdition, r.edition_id, r);

  const results = [...byEdition.values()].map(set => {
    set.sort((a, b) => SOURCE_PRIORITY.indexOf(a.source) - SOURCE_PRIORITY.indexOf(b.source));
    const main = set[0];
    const scale = s => set.find(r => (s === "itra" ? r.source !== "utmb" : r.source === "utmb"))?.index ?? null;
    return {
      race: main.race_id, year: main.year, edition: main.edition_id,
      rank: main.gender_rank ?? null, time_s: main.time_s ?? null,
      itra: scale("itra"), utmb: scale("utmb"),
    };
  }).sort((a, b) => b.year - a.year || a.race.localeCompare(b.race));

  // Name: the most frequent spelling, ITRA's preferred on ties.
  const counts = new Map();
  for (const r of rs) if (!maskedFirst(r.runner)) counts.set(r.runner, (counts.get(r.runner) ?? 0) + (r.source === "itra" ? 1.1 : 1));
  const name = displayName([...counts].sort((a, b) => b[1] - a[1])[0][0]);
  const nats = new Map();
  for (const r of rs) if (r.nationality?.trim()) nats.set(r.nationality.trim(), (nats.get(r.nationality.trim()) ?? 0) + 1);
  const nat = [...nats].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { name, nat, results, homonyms: bySet.size < rs.length };
}

// The runners an athlete met most often (same edition, same gender), with how often each finished ahead.
export function rivalsOf(athletes, max = 6) {
  const byEdition = new Map();
  for (const a of athletes) for (const r of a.results) if (r.rank != null) push(byEdition, r.edition, { a, r });
  const meet = new Map();                 // athlete id → Map(rival id → { n, ahead })
  for (const list of byEdition.values()) {
    for (const x of list) for (const y of list) {
      if (x === y || x.a.gender !== y.a.gender) continue;
      const m = meet.get(x.a.id) ?? meet.set(x.a.id, new Map()).get(x.a.id);
      const c = m.get(y.a.id) ?? m.set(y.a.id, { n: 0, ahead: 0 }).get(y.a.id);
      c.n++;
      if (x.r.rank < y.r.rank) c.ahead++;
    }
  }
  const out = new Map();
  for (const [id, m] of meet) {
    out.set(id, [...m].filter(([, c]) => c.n >= 2).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .slice(0, max).map(([rid, c]) => ({ id: rid, n: c.n, ahead: c.ahead })));
  }
  return out;
}
