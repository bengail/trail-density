// App icons (PWA manifest, iOS home screen) drawn from the favicon's mark: run `node scripts/icons.mjs` after changing it.
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";

const INK = "#2b231d", CLAY = "#d2703a";
// "any": the favicon's rounded square. "maskable": full bleed, the mark kept inside the central safe circle.
const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="${INK}"/><path d="M5 25 L12 14 L18 18 L27 7" fill="none" stroke="${CLAY}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${INK}"/><g transform="translate(16 16) scale(0.62) translate(-16 -16)"><path d="M5 25 L12 14 L18 18 L27 7" fill="none" stroke="${CLAY}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
writeFileSync("public/icons/icon-192.png", png(any, 192));
writeFileSync("public/icons/icon-512.png", png(any, 512));
writeFileSync("public/icons/maskable-512.png", png(full, 512));
// iOS rounds the corners itself and shows transparency as black: full bleed, mark a little larger.
writeFileSync("public/icons/apple-touch-icon.png", png(full.replace("scale(0.62)", "scale(0.74)"), 180));
