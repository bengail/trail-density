// Click-to-sort for every <table class="sortable">, including tables re-rendered in the browser.
// A cell sorts on its data-sort attribute, else its text; "–" or empty sorts last whatever the direction.
// Numeric columns start descending, text ascending; a header with data-sort-first="asc|desc" overrides that.

type Key = number | string | null;

function key(cell: Element | undefined, lang: string): Key {
  if (!cell) return null;
  const raw = (cell.getAttribute("data-sort") ?? cell.textContent ?? "").trim();
  if (raw === "" || raw === "–" || raw === "-") return null;
  let n = raw.replace(/[\s  ]/g, "").replace(/^−/, "-");
  n = lang === "fr" ? n.replace(",", ".") : n.replace(/,/g, "");
  return /^[-+]?\d+(\.\d+)?$/.test(n) ? Number(n) : raw;
}

function sortBy(th: HTMLTableCellElement) {
  const table = th.closest("table")!;
  const body = table.tBodies[0];
  if (!body) return;
  const col = th.cellIndex;
  const lang = document.documentElement.lang || "en";
  const rows = [...body.rows].map((tr, i) => ({ tr, i, k: key(tr.cells[col], lang) }));
  const numeric = rows.some(r => typeof r.k === "number") && rows.every(r => r.k == null || typeof r.k === "number");
  const current = th.getAttribute("aria-sort");
  const first = (th.dataset.sortFirst ?? (numeric ? "desc" : "asc")) === "asc" ? "ascending" : "descending";
  const dir = current === "ascending" ? "descending" : current === "descending" ? "ascending" : first;
  const sign = dir === "ascending" ? 1 : -1;
  const coll = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  rows.sort((a, b) => {
    if (a.k == null || b.k == null) return a.k == null && b.k == null ? a.i - b.i : a.k == null ? 1 : -1;
    const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : coll.compare(String(a.k), String(b.k));
    return c * sign || a.i - b.i;
  });
  body.append(...rows.map(r => r.tr));
  table.querySelectorAll("thead th[aria-sort]").forEach(h => h.removeAttribute("aria-sort"));
  th.setAttribute("aria-sort", dir);
}

// Each header gets a button, so the sort works from the keyboard and screen readers announce it.
function enhance(root: ParentNode) {
  root.querySelectorAll<HTMLTableCellElement>("table.sortable thead th:not([data-nosort])").forEach(th => {
    if (th.querySelector(":scope > button.sort")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sort";
    b.append(...th.childNodes);
    th.append(b);
  });
}

export function initSortable() {
  enhance(document);
  document.addEventListener("click", e => {
    const b = (e.target as Element).closest?.("table.sortable thead th > button.sort");
    if (b) sortBy(b.parentElement as HTMLTableCellElement);
  });
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) if (n instanceof Element) enhance(n);
  }).observe(document.body, { childList: true, subtree: true });
}
