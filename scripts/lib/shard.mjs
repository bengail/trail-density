// Which data/athletes/<n>.json holds a runner. Keep in step with site/src/lib/shard.ts and mcp/src/index.ts.
export const SHARDS = 512;
export function shardOf(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return h % SHARDS;
}
