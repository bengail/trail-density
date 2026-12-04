// Link-preview image of a runner, shared by the French and English pages: /og/runner/<id>.png.
// Only runners with RUNNER_IMAGE_MIN_TOP10 top 10s or more (Cloudflare Pages allows 20,000 files per deploy);
// the Pages Function in functions/ falls back to /og/<lang>/runner.png for the others.
import type { APIRoute } from "astro";
import { loadAthletes, loadAthlete } from "../../../lib/data";
import { runnerImage, RUNNER_IMAGE_MIN_TOP10 } from "../../../lib/og";

export function getStaticPaths() {
  return loadAthletes().filter(e => e[5] >= RUNNER_IMAGE_MIN_TOP10).map(e => ({ params: { id: e[0] } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(runnerImage(loadAthlete(params.id!)), { headers: { "Content-Type": "image/png" } });
