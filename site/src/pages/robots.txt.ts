// Head-to-head and compare pages with parameters (?a=&b=, ?c=) form an endless set of URLs, each one a Pages
// Function call (the free plan allows 100,000 a day for the whole account): crawlers may only visit their
// landing pages. Runner pages stay open, and the sitemap only lists the best-known ones (see sitemap.xml.ts).
import type { APIRoute } from "astro";

const CLOSED = ["/fr/duel/?", "/en/head-to-head/?", "/fr/comparer/?", "/en/compare/?"];

export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\n${CLOSED.map(p => `Disallow: ${p}\n`).join("")}\nSitemap: ${new URL("/sitemap.xml", site)}\n`,
    { headers: { "Content-Type": "text/plain" } });
