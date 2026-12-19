// Runner records are grouped in SHARDS files, data/athletes/<n>.json = { id: record } (Cloudflare Pages allows
// 20,000 files per deployment, and one file per runner was using most of them).
// Same function in scripts/lib/shard.mjs (export) and mcp/src/index.ts.
export const SHARDS = 512;
export function shardOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return h % SHARDS;
}
export const athleteFile = (id: string) => `athletes/${shardOf(id)}.json`;
