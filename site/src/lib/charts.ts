// SVG charts as plain strings: rendered at build time and re-rendered in the browser when the edition changes.
// Colours come from CSS classes (.m / .f), so light and dark themes need nothing here.
import type { Edition, GenderBlock } from "./types";

const WIDE = 720, NARROW = 360, NARROW_HEIGHT = 240;
const PAD = { top: 16, right: 44, bottom: 28, left: 40 };

// Phones get their own geometry: scaling the wide chart down makes it far too small to read or touch.
function both(draw: (W: number, height: number) => string, height: number) {
  const wide = draw(WIDE, height);
  return wide && `<div class="chart-wide">${wide}</div><div class="chart-narrow">${draw(NARROW, NARROW_HEIGHT)}</div>`;
}

function niceRange(values: number[], step: number, pad = 0) {
  const lo = Math.floor((Math.min(...values) - pad) / step) * step;
  const hi = Math.ceil((Math.max(...values) + pad) / step) * step;
  return [lo, hi === lo ? lo + step : hi];
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function yAxis(lo: number, hi: number, step: number, y: (v: number) => number, width: number) {
  let out = "";
  for (let v = lo; v <= hi; v += step) {
    out += `<line class="grid" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(v)}" y2="${y(v)}"/>`;
    out += `<text class="tick" x="${PAD.left - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  return out;
}

// RCI10 per edition, one line per gender (primary source); a second source, if given, as dashed lines.
export interface HistoryOptions { name: string; fmt: (v: number) => string; alt?: { source: string; label: string } }

export function historyChart(editions: Edition[], labels: { M: string; F: string }, options: HistoryOptions) {
  return both((W, height) => drawHistory(W, height, editions, labels, options), 260);
}

function drawHistory(W: number, height: number, editions: Edition[], labels: { M: string; F: string }, { name, fmt, alt }: HistoryOptions) {
  const pts = { M: [] as [number, number][], F: [] as [number, number][] };
  const altPts = { M: [] as [number, number][], F: [] as [number, number][] };
  for (const e of [...editions].sort((a, b) => a.year - b.year)) {
    for (const g of ["M", "F"] as const) {
      if (e[g]?.rci10 != null) pts[g].push([e.year, e[g]!.rci10!]);
      const a = alt && e.source !== alt.source ? e.sources[alt.source]?.[g]?.rci10 : null;
      if (a != null) altPts[g].push([e.year, a]);
    }
  }
  const all = [...pts.M, ...pts.F, ...altPts.M, ...altPts.F];
  if (all.length < 2) return "";
  const years = all.map(p => p[0]);
  const x0 = Math.min(...years), x1 = Math.max(...years);
  const [lo, hi] = niceRange(all.map(p => p[1]), 50, 5);
  const x = (v: number) => PAD.left + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (height - PAD.top - PAD.bottom);

  let svg = yAxis(lo, hi, 50, y, W);
  const span = x1 - x0, narrow = W === NARROW;
  const every = narrow ? (span > 16 ? 8 : span > 8 ? 4 : span > 4 ? 2 : 1) : span > 16 ? 5 : span > 8 ? 2 : 1;
  for (let yr = x0; yr <= x1; yr++) {
    if (yr !== x1 && ((yr - x0) % every || x1 - yr < every / 2)) continue;   // the last year always shows
    svg += `<text class="tick" x="${x(yr)}" y="${height - 8}" text-anchor="middle">${yr}</text>`;
  }
  // End labels: keep them apart when both genders finish at nearly the same value.
  const ends = Object.fromEntries((["M", "F"] as const).filter(g => pts[g].length).map(g => [g, y(pts[g][pts[g].length - 1][1])]));
  if (ends.M != null && ends.F != null && Math.abs(ends.M - ends.F) < 26) {
    const midY = (ends.M + ends.F) / 2, upper = ends.M <= ends.F ? "M" : "F";
    ends[upper] = midY - 13; ends[upper === "M" ? "F" : "M"] = midY + 13;
  }
  // One hidden mark per edition year: the race page shows the one of the edition on screen.
  for (const yr of new Set(years)) {
    svg += `<line class="year-mark" data-mark="${yr}" x1="${x(yr)}" x2="${x(yr)}" y1="${PAD.top}" y2="${height - PAD.bottom}"/>`;
  }
  for (const g of ["M", "F"] as const) {
    const p = altPts[g];
    if (!p.length) continue;
    svg += `<polyline class="line alt ${g.toLowerCase()}" points="${p.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")}"/>`;
    svg += p.map(([a, b]) => `<circle class="hit" data-y="${a}" data-src="${alt!.source}" cx="${x(a)}" cy="${y(b)}" r="${narrow ? 20 : 14}"><title>${a} · ${esc(labels[g])} · ${esc(alt!.label)} ${fmt(b)}</title></circle>`).join("");
  }
  for (const g of ["M", "F"] as const) {
    const p = pts[g];
    if (!p.length) continue;
    svg += `<polyline class="line ${g.toLowerCase()}" points="${p.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")}"/>`;
    for (const [a, b] of p) {
      svg += `<circle class="dot ${g.toLowerCase()}" cx="${x(a)}" cy="${y(b)}" r="4"/>`;
    }
  }
  // Drawn last, so the wide click areas sit above every line.
  for (const g of ["M", "F"] as const) {
    for (const [a, b] of pts[g]) {
      svg += `<circle class="hit" data-y="${a}" cx="${x(a)}" cy="${y(b)}" r="${narrow ? 20 : 14}"><title>${a} · ${esc(labels[g])} ${fmt(b)}</title></circle>`;
    }
  }
  for (const g of ["M", "F"] as const) {
    const p = pts[g];
    if (!p.length) continue;
    const [la, lb] = p[p.length - 1];
    svg += `<text class="end-label ${g.toLowerCase()}" x="${x(la) + 8}" y="${ends[g] + 4}">${Math.round(lb)}</text>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(name)}">${svg}</svg>`;
}

// Index of the top 50, rank by rank.
export function densityChart(blocks: { M?: GenderBlock; F?: GenderBlock }, labels: { M: string; F: string }, name: string) {
  return both((W, height) => drawDensity(W, height, blocks, labels, name), 260);
}

function drawDensity(W: number, height: number, blocks: { M?: GenderBlock; F?: GenderBlock }, labels: { M: string; F: string }, name: string) {
  const curves = (["M", "F"] as const).filter(g => blocks[g]?.curve.length);
  if (!curves.length) return "";
  const n = Math.max(...curves.map(g => blocks[g]!.curve.length));
  const [lo, hi] = niceRange(curves.flatMap(g => blocks[g]!.curve), 100);
  const x = (rank: number) => PAD.left + ((rank - 1) / Math.max(1, n - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (height - PAD.top - PAD.bottom);

  let svg = yAxis(lo, hi, 100, y, W);
  for (const r of [1, 10, 20, 30, 40, 50].filter(r => r <= n)) {
    svg += `<text class="tick" x="${x(r)}" y="${height - 8}" text-anchor="middle">${r}</text>`;
  }
  svg += `<line class="marker" x1="${x(10)}" x2="${x(10)}" y1="${PAD.top}" y2="${height - PAD.bottom}"/>`;
  for (const g of curves) {
    const c = blocks[g]!.curve;
    const cls = g.toLowerCase();
    svg += `<polyline class="line ${cls}" points="${c.map((v, i) => `${x(i + 1)},${y(v)}`).join(" ")}"/>`;
    svg += c.map((v, i) => `<circle class="hit" data-label="${esc(labels[g])} · ${i + 1} · ${v}" cx="${x(i + 1)}" cy="${y(v)}" r="5"><title>${esc(labels[g])} · ${i + 1} · ${v}</title></circle>`).join("");
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(name)}">${svg}</svg>`;
}

// Mirrored histogram of the whole field: men to the left, women to the right, in % of each field.
export function fieldChart(blocks: { M?: GenderBlock; F?: GenderBlock }, name: string) {
  return both((W, height) => drawField(W, height, blocks, name), 300);
}

function drawField(W: number, height: number, blocks: { M?: GenderBlock; F?: GenderBlock }, name: string) {
  const gs = (["M", "F"] as const).filter(g => blocks[g]?.n);
  if (!gs.length) return "";
  const h = blocks[gs[0]]!.hist;
  const share = Object.fromEntries(gs.map(g => {
    const counts = blocks[g]!.hist.counts, total = counts.reduce((a, b) => a + b, 0) || 1;
    return [g, counts.map(c => c / total)];
  })) as Record<"M" | "F", number[]>;
  const used = h.counts.map((_, i) => gs.some(g => share[g][i] > 0));
  const first = used.indexOf(true), last = used.lastIndexOf(true);
  const bins = last - first + 1;
  const max = Math.max(...gs.flatMap(g => share[g]));
  const mid = W / 2, half = mid - 56;
  const rowH = (height - 8) / bins;

  let svg = "";
  for (let k = 0; k < bins; k++) {
    const i = last - k;                                       // highest index on top
    const yy = 4 + k * rowH;
    const from = h.start + i * h.step;
    if (i % 2 === 0 || bins < 14) svg += `<text class="tick" x="${mid}" y="${yy + rowH / 2 + 4}" text-anchor="middle">${from}</text>`;
    for (const g of gs) {
      const v = share[g][i];
      if (!v) continue;
      const len = (v / max) * half;
      const xx = g === "M" ? mid - 28 - len : mid + 28;
      svg += `<rect class="bar ${g.toLowerCase()}" x="${xx}" y="${yy + 1}" width="${len}" height="${Math.max(1, rowH - 2)}" rx="2"><title>${from}–${from + h.step - 1} · ${(v * 100).toFixed(1)} %</title></rect>`;
    }
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(name)}">${svg}</svg>`;
}

// Several races on one chart (Compare page). Each series gets a colour class (.c1 … .c4).
export interface Series { label: string; cls: string; pts: [number, number][] }

// Moves label positions apart so that none are closer than `gap` px, keeping their order.
function spread(ys: number[], gap: number) {
  const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b]);
  const out = [...ys];
  for (let k = 1; k < order.length; k++) {
    const prev = out[order[k - 1]], i = order[k];
    if (out[i] - prev < gap) out[i] = prev + gap;
  }
  return out;
}

// x = a number (year or rank), y = a score; lines with dots when there are few points.
export interface SeriesOptions { name: string; fmt: (v: number) => string; xStep?: number; yStep?: number; xTicks?: number[]; height?: number; dots?: boolean; narrow?: boolean }

// `narrow` adds a phone-sized drawing (shown under 480 px by the .chart-wide / .chart-narrow rules).
export function seriesChart(series: Series[], options: SeriesOptions) {
  if (!options.narrow) return drawSeries(WIDE, options.height ?? 260, series, options);
  return both((W, height) => drawSeries(W, height, series, options), options.height ?? 260);
}

function drawSeries(W: number, height: number, series: Series[], { name, fmt, xStep = 1, yStep = 50, xTicks, dots = true }: SeriesOptions) {
  const used = series.filter(s => s.pts.length);
  const all = used.flatMap(s => s.pts);
  if (all.length < 2) return "";
  const xs = all.map(p => p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const [lo, hi] = niceRange(all.map(p => p[1]), yStep, 5);
  const x = (v: number) => PAD.left + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (height - PAD.top - PAD.bottom);

  let svg = yAxis(lo, hi, yStep, y, W);
  const span = x1 - x0, every = xStep * (W === NARROW ? (span > 8 ? 4 : span > 4 ? 2 : 1) : span > 16 ? 5 : span > 8 ? 2 : 1);
  // The last value always shows; a regular tick too close to it gives way (2024 and 2026 would overlap).
  const regular = Array.from({ length: Math.floor(span / every) + 1 }, (_, k) => x0 + k * every);
  const ticks = xTicks ?? (span % every ? regular.filter(v => x1 - v >= every * 0.75).concat([x1]) : regular);
  for (const v of ticks) svg += `<text class="tick" x="${x(v)}" y="${height - 8}" text-anchor="middle">${v}</text>`;
  const ends = spread(used.map(s => y(s.pts[s.pts.length - 1][1])), 18);
  used.forEach((s, k) => {
    svg += `<polyline class="line ${s.cls}" points="${s.pts.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")}"/>`;
    for (const [a, b] of s.pts) {
      svg += dots
        ? `<circle class="dot ${s.cls}" cx="${x(a)}" cy="${y(b)}" r="3.5"><title>${esc(s.label)} · ${a} · ${fmt(b)}</title></circle>`
        : `<circle class="hit" cx="${x(a)}" cy="${y(b)}" r="5"><title>${esc(s.label)} · ${a} · ${fmt(b)}</title></circle>`;
    }
    const [la, lb] = s.pts[s.pts.length - 1];
    svg += `<text class="end-label ${s.cls}" x="${x(la) + 8}" y="${ends[k] + 4}">${Math.round(lb)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(name)}">${svg}</svg>`;
}
