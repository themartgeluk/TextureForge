import { performance } from "node:perf_hooks";

const sizes = (process.env.TEXTUREFORGE_PROFILE_SIZES || "10000,50000,100000").split(",").map(Number);
const rounds = Number(process.env.TEXTUREFORGE_PROFILE_ROUNDS || 12);
const queries = ["stone", "oak", "diamond", "zombie", "water", "glass", "texture_09"];

if (!Number.isSafeInteger(rounds) || rounds < 3 || rounds > 100) throw new Error("TEXTUREFORGE_PROFILE_ROUNDS must be 3–100");
if (!sizes.length || sizes.some(n => !Number.isSafeInteger(n) || n < 100 || n > 250000)) throw new Error("Profile sizes must be 100–250000");

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
}
function measure(fn) {
  for (let i = 0; i < 3; i++) fn();
  const samples = [];
  let matches = 0;
  for (let r = 0; r < rounds; r++) {
    const start = performance.now();
    for (const q of queries) matches += fn(q);
    samples.push(performance.now() - start);
  }
  return { medianMs: percentile(samples, .5), p95Ms: percentile(samples, .95), matches };
}
for (const size of sizes) {
  const paths = Array.from({ length: size }, (_, i) => {
    const names = ["stone", "oak_planks", "diamond", "zombie", "water", "glass"];
    return `minecraft/textures/${i % 6 === 0 ? "block" : i % 6 === 3 ? "entity" : "item"}/${names[i % names.length]}_texture_${String(i).padStart(6, "0")}.png`;
  });
  const index = paths.map(p => p.toLowerCase());
  const baseline = measure(q => paths.reduce((n, p) => n + Number(p.toLowerCase().includes(q)), 0));
  const cached = measure(q => index.reduce((n, p) => n + Number(p.includes(q)), 0));
  if (baseline.matches !== cached.matches) throw new Error("Profile implementations returned different match counts");
  console.log(JSON.stringify({ textures: size, rounds, queries: queries.length, baseline, cached, speedRatio: Number((baseline.medianMs / Math.max(cached.medianMs, .0001)).toFixed(2)), heapUsedMB: Number((process.memoryUsage().heapUsed / 1048576).toFixed(1)) }));
}
console.log("Synthetic Node.js profile only; use the in-app Performance panel/browser profiler for real interaction timings.");
