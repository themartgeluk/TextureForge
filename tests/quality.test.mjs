import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { deflateSync } from "node:zlib";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");


function makePngDataUrl() {
  const crc32 = (data) => {
    let crc = 0xffffffff;
    for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const name = Buffer.from(type), body = Buffer.concat([name, data]), out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), data.length + 8); return out;
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  const bytes = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from([0, 0, 0, 0, 0]))), chunk("IEND", Buffer.alloc(0))]);
  return "data:image/png;base64," + bytes.toString("base64");
}

function extractFunction(name) {
  const start = html.indexOf("function " + name + "(");
  assert.notEqual(start, -1, "index.html must define " + name);
  const open = html.indexOf("{", start);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error("Unclosed function " + name);
}

function sandboxFor(functionNames, extras = {}) {
  const sandbox = { atob, Uint8Array, Uint32Array, Set, Error, console, ...extras };
  vm.createContext(sandbox);
  vm.runInContext(functionNames.map(extractFunction).join("\n"), sandbox);
  return sandbox;
}

test("PNG validator accepts a valid 1x1 PNG and rejects corrupt data", () => {
  const s = sandboxFor(["pngCrc32", "validatePngData"]);
  const png = makePngDataUrl();
  assert.equal(s.validatePngData(png, "fixture").width, 1);
  assert.throws(() => s.validatePngData("data:image/png;base64,AAAA", "bad"), /signature|length/i);
  const corrupted = png.slice(0, -8) + "AAAAAAA=";
  assert.throws(() => s.validatePngData(corrupted, "corrupt"), /checksum|incomplete|trailing/i);
});

test("flood fill visits each connected pixel once and respects boundaries", () => {
  const width = 3, height = 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) pixels.set([10, 20, 30, 255], i * 4);
  pixels.set([99, 99, 99, 255], 4 * 4);
  let stored = 0, writes = 0;
  const context = { getImageData: () => ({ data: pixels }), putImageData: () => writes++ };
  const canvas = { width, height, getContext: () => context };
  const s = sandboxFor(["floodFill"], { canvas: () => canvas, storeCanvas: () => stored++, toast: () => assert.fail("unexpected toast") });
  s.floodFill(0, 0, "#ff0000");
  assert.deepEqual([...pixels.slice(0, 4)], [255, 0, 0, 255]);
  assert.deepEqual([...pixels.slice(4 * 4, 5 * 4)], [99, 99, 99, 255]);
  assert.equal(stored, 1);
  assert.equal(writes, 1);
  s.floodFill(-1, 0, "#000000");
  s.floodFill(3, 0, "#000000");
  assert.equal(stored, 1, "out-of-range starts must be ignored");
});

test("Bedrock resolver matches exact atlas variants and refuses unknown textures", () => {
  const atlas = { texture_data: {
    stone: { textures: "textures/blocks/stone" },
    grass: { textures: ["textures/blocks/grass_top", "textures/blocks/grass_side"] }
  }};
  const s = sandboxFor(["atlasTexturePaths", "resolveBedrockAtlasEntry"], { bedrockVerifiedAliases: { terrain: { grass_side: "grass" } } });
  const result = s.resolveBedrockAtlasEntry("grass_side", atlas, "terrain");
  assert.equal(result.key, "grass");
  assert.equal(result.path, "textures/blocks/grass_side");
  assert.equal(s.resolveBedrockAtlasEntry("not_in_atlas", atlas, "terrain"), null);
});

test("pack validator rejects empty projects, unsafe paths and unsupported versions", () => {
  const s = sandboxFor(["pngCrc32", "validatePngData", "validatePackProject"], {
    packFormats: { "1.21.11": 75 },
    bedrockTextureInfo: () => ({ path: "textures/blocks/stone" })
  });
  assert.throws(() => s.validatePackProject(null), /Project data is missing/);
  assert.throws(() => s.validatePackProject({ edition: "Java", name: "Test", description: "", textures: {} }), /at least one/);
  assert.throws(() => s.validatePackProject({ edition: "Java", name: "Test", description: "", version: "1.21.11", textures: { "../stone.png": "bad" } }), /Invalid texture path/);
});
