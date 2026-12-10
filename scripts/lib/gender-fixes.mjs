// Gender corrections from catalog/gender-fixes.yaml, for runners a source files under the wrong gender.
import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { CATALOG_DIR } from "./catalog.mjs";

const words = name => name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .split(/[^a-z]+/).filter(Boolean).sort().join(" ");

export async function loadGenderFixes() {
  const list = YAML.parse(await fs.readFile(path.join(CATALOG_DIR, "../gender-fixes.yaml"), "utf8")) || [];
  for (const f of list) {
    if (!f.runner || !["itra", "utmb", "legacy"].includes(f.source) || !["M", "F"].includes(f.gender))
      throw new Error(`catalog/gender-fixes.yaml: bad entry ${JSON.stringify(f)}`);
  }
  return list.map(f => ({ ...f, key: words(f.runner) }));
}

// Sets the right gender on matching results; returns the names changed.
export function applyGenderFixes(results, source, fixes) {
  const changed = [];
  for (const r of results) {
    const fix = fixes.find(f => f.source === source && r.runner && f.key === words(r.runner));
    if (fix && r.gender !== fix.gender) { r.gender = fix.gender; changed.push(r.runner); }
  }
  return changed;
}
