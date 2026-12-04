// { race id: name }, small enough for the Pages Function to read on each compare link (index.json is 340 KB).
import type { APIRoute } from "astro";
import { loadIndex } from "../../lib/data";

export const GET: APIRoute = () =>
  new Response(JSON.stringify(Object.fromEntries(loadIndex().races.map(r => [r.id, r.name]))), { headers: { "Content-Type": "application/json" } });
