// UTMB World API (api.utmb.world). Results need the short-lived access_token from the browser session.
import { cached } from "./cache.mjs";
import { toIso2 } from "./countries.mjs";

const API = "https://api.utmb.world";
const PAGE = 1000;   // the API serves whole rankings (3000 tested); 50 per page took 40+ requests for a big race
const sleep = ms => new Promise(r => setTimeout(r, ms));

// One pace for every caller, parallel or not. The API answers 503 when busy and 429 when asked too much:
// both push the next request back for everyone, and a 429 that lasts stops the run instead of insisting.
const GAP_MS = 400;
let nextAt = 0, limited = false;

async function api(path, params, token) {
  const qs = new URLSearchParams(params).toString();
  for (let attempt = 1; ; attempt++) {
    if (limited) throw new Error("UTMB_RATE_LIMITED");
    const at = Math.max(Date.now(), nextAt);
    nextAt = at + GAP_MS;
    await sleep(at - Date.now());
    const resp = await fetch(`${API}/${path}?${qs}`, {
      headers: {
        accept: "application/json",
        origin: "https://utmb.world",
        referer: "https://utmb.world/",
        "x-tenant-id": "worldseries",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    if (resp.ok) return resp.json();
    if (resp.status === 429) {
      const wait = (Number(resp.headers.get("retry-after")) || 60) * 1000;
      if (attempt >= 3 || wait > 5 * 60e3) { limited = true; throw new Error("UTMB_RATE_LIMITED"); }
      nextAt = Math.max(nextAt, Date.now() + wait);
      continue;
    }
    if (resp.status >= 500 && attempt < 6) { nextAt = Math.max(nextAt, Date.now() + 2000 * attempt); continue; }
    throw new Error(`api.utmb.world ${path} → HTTP ${resp.status}`);
  }
}

// Fetches the whole ranking of one race (all pages, both genders, DNFs included). Cached as one payload.
export async function fetchUtmbResults(uri, getToken, { refresh = false } = {}) {
  return cached("utmb", uri, "json", async () => {
    const token = await getToken();
    if (!token) throw new Error("UTMB_LOGIN_REQUIRED");
    const rows = [];
    let total = Infinity;
    for (let offset = 0; offset < total; offset += PAGE) {
      const data = await api(`races/${uri}/results`, { lang: "en", limit: PAGE, offset }, token);
      if (!data.isLogged) throw new Error("UTMB_LOGIN_REQUIRED");
      total = data.nbHits ?? 0;
      rows.push(...(data.results || []));
      if (!data.results?.length) break;
    }
    return JSON.stringify({ uri, fetched_at: new Date().toISOString(), nbHits: total, results: rows });
  }, { refresh });
}

// → [{ rank, gender, index, runner, nationality, time_s }] (finishers with an index only)
export function parseUtmbResults(body) {
  const data = JSON.parse(body);
  return data.results
    .filter(r => Number.isFinite(r.rank) && r.rank >= 1 && r.index > 0)
    .map(r => ({
      rank: r.rank,
      gender: r.gender === "H" ? "M" : r.gender === "F" ? "F" : null,
      index: r.index,
      runner: r.fullname || null,
      nationality: toIso2(r.nationalityCode),
      time_s: parseTime(r.time),
    }));
}

export function parseTime(t) {
  const m = /^(\d+):(\d{2}):(\d{2})$/.exec(String(t || "").trim());
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : null;
}

