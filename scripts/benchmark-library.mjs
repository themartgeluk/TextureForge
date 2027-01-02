import { performance } from "node:perf_hooks";

const total = Number(process.env.TEXTUREFORGE_BENCH_TEXTURES || 20000);
const rounds = Number(process.env.TEXTUREFORGE_BENCH_ROUNDS || 40);
if (!Number.isSafeInteger(total) || total < 1 || total > 250000) throw new Error("TEXTUREFORGE_BENCH_TEXTURES must be 1–250000");
if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 1000) throw new Error("TEXTUREFORGE_BENCH_ROUNDS must be 1–1000");

const groups = ["block", "item", "entity", "environment", "gui", "particle"];
const paths = Array.from({ length: total }, (_, i) =>
  `minecraft/textures/${groups[i % groups.length]}/fixture_${String(i).padStart(6, "0")}.png`
);
const lowerIndex = paths.map(path => path.toLowerCase());
const queries = ["fixture_000", "fixture_010", "fixture_100", "fixture_500", "fixture_999"];

function measure(fn) {
  const start = performance.now();
  let hits = 0;
  for (let r = 0; r < rounds; r++) for (const q of queries) hits += fn(q).length;
  return { ms: performance.now() - start, hits };
}

const baseline = measure(q => paths.filter(path => path.toLowerCase().includes(q)));
const indexed = measure(q => {
  const matches = [];
  for (let i = 0; i < paths.length; i++) if (lowerIndex[i].includes(q)) matches.push(paths[i]);
  return matches;
});
if (baseline.hits !== indexed.hits) throw new Error("Search benchmark implementations returned different results");

const ratio = indexed.ms > 0 ? baseline.ms / indexed.ms : 0;
console.log(`TextureForge texture search benchmark`);
console.log(`Textures: ${total.toLocaleString()} | rounds: ${rounds} | queries per round: ${queries.length}`);
console.log(`Baseline (lowercase each path): ${baseline.ms.toFixed(2)} ms`);
console.log(`Precomputed lowercase index:     ${indexed.ms.toFixed(2)} ms`);
console.log(`Observed speed ratio:            ${ratio.toFixed(2)}x`);
console.log(`Matching results:                ${baseline.hits.toLocaleString()} (identical)`);
console.log("Note: synthetic Node.js microbenchmark; not a measurement of the running Tauri UI.");
