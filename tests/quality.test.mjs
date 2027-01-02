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
  const sandbox = { atob, Uint8Array, Uint32Array, Set, Error, console, structuredClone, ...extras };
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

test("Java exports write version-specific pack.mcmeta metadata", async () => {
  class FakeZip {
    constructor() { this.files = {}; }
    file(path, data, options) { this.files[path] = { data, options }; return this; }
    async generateAsync() { return this.files; }
  }
  const s = sandboxFor(["pngCrc32", "validatePngData", "validatePackProject", "makePackBlob"], {
    JSZip: FakeZip,
    packFormats: { "1.21.11": 75, "1.21.9": 69 },
    bedrockTextureInfo: () => ({ path: "textures/blocks/stone", atlas: "terrain", key: "stone" })
  });
  const png = makePngDataUrl();
  for (const [version, expected] of [["1.21.11", 75], ["1.21.9", 69]]) {
    const files = await s.makePackBlob({ edition: "Java", name: "Test", description: "Test pack", version, textures: { "minecraft/textures/block/stone.png": png } });
    const metadata = JSON.parse(files["pack.mcmeta"].data);
    assert.equal(metadata.pack.pack_format, expected);
    assert.deepEqual(metadata.pack.min_format, [expected, 0]);
    assert.deepEqual(metadata.pack.max_format, [expected, 0]);
    assert.ok(files["assets/minecraft/textures/block/stone.png"]);
  }
});

test("Bedrock export writes a valid resource-pack manifest and atlas files", async () => {
  class FakeZip {
    constructor() { this.files = {}; }
    file(path, data, options) { this.files[path] = { data, options }; return this; }
    async generateAsync() { return this.files; }
  }
  let id = 0;
  const s = sandboxFor(["buildBedrockPack"], {
    JSZip: FakeZip,
    terrainAtlasSource: { resource_pack_name: "Vanilla", texture_name: "atlas.terrain", texture_data: { stone: { textures: "textures/blocks/stone" } } },
    itemAtlasSource: { resource_pack_name: "Vanilla", texture_name: "atlas.items", texture_data: {} },
    bedrockTextureInfo: () => ({ path: "textures/blocks/stone", atlas: "terrain", key: "stone" }),
    bedrockKey: () => "stone",
    uuid: () => "00000000-0000-4000-8000-" + String(++id).padStart(12, "0")
  });
  const files = await s.buildBedrockPack({ name: "Test Bedrock", description: "Test pack" }, [["minecraft/textures/block/stone.png", makePngDataUrl()]], null);
  const manifest = JSON.parse(files["manifest.json"].data);
  assert.equal(manifest.format_version, 2);
  assert.equal(manifest.header.name, "Test Bedrock");
  assert.equal(manifest.modules[0].type, "resources");
  assert.equal(manifest.header.uuid === manifest.modules[0].uuid, false);
  assert.ok(files["textures/terrain_texture.json"]);
  assert.ok(files["textures/item_texture.json"]);
  assert.ok(files["textures/blocks/stone.png"]);
});

test("editor rotate transform swaps canvas dimensions and saves", () => {
  const calls = [];
  const original = {
    width: 2, height: 3,
    getContext: () => ({ drawImage: (...args) => calls.push(["original", ...args]) })
  };
  const temp = {
    width: 0, height: 0,
    getContext: () => ({ translate: (...args) => calls.push(["translate", ...args]), rotate: (...args) => calls.push(["rotate", ...args]), drawImage: (...args) => calls.push(["temp", ...args]) })
  };
  const s = sandboxFor(["transformCanvas"], {
    canvas: () => original,
    document: { createElement: () => temp },
    selected: "minecraft/textures/block/stone.png",
    snapshot: () => calls.push(["snapshot"]),
    storeCanvas: () => calls.push(["save"]),
    $: () => ({ textContent: "" })
  });
  s.transformCanvas("rotate");
  assert.equal(original.width, 3);
  assert.equal(original.height, 2);
  assert.ok(calls.some(x => x[0] === "save"));
});

test("texture categories cover common vanilla library paths", () => {
  const s = sandboxFor(["groupOf"]);
  const cases = [
    ["minecraft/textures/block/stone.png", "Blocks"],
    ["minecraft/textures/item/iron_ingot.png", "Items"],
    ["minecraft/textures/entity/zombie/zombie.png", "Entities"],
    ["minecraft/textures/environment/rain.png", "Environment"],
    ["minecraft/textures/gui/widgets.png", "GUI"],
    ["minecraft/textures/particle/flame.png", "Particles"],
    ["minecraft/textures/misc/enchanted_item_glint.png", "Miscellaneous"]
  ];
  for (const [path, expected] of cases) assert.equal(s.groupOf(path), expected, path);
});

test("project defaults and onboarding controls have matching dialog markup", () => {
  for (const id of ["helpDialog", "settingsDialog", "helpOpen", "settingsOpen", "defaultEdition", "defaultVersion", "exportNaming", "dismissWelcome"]) {
    assert.match(html, new RegExp('id="' + id + '"'), "missing UI element " + id);
  }
  assert.match(html, /textureforge\.preferences\.v1/);
  assert.match(html, /textureforge\.welcomeDismissed/);
  assert.match(html, /prefers-reduced-motion/);
});

test("editor flip transform preserves dimensions and saves", () => {
  const calls = [];
  const original = {
    width: 4, height: 2,
    getContext: () => ({ drawImage: (...args) => calls.push(["original", ...args]) })
  };
  const temp = {
    width: 0, height: 0,
    getContext: () => ({ translate: (...args) => calls.push(["translate", ...args]), scale: (...args) => calls.push(["scale", ...args]), drawImage: (...args) => calls.push(["temp", ...args]) })
  };
  const s = sandboxFor(["transformCanvas"], {
    canvas: () => original,
    document: { createElement: () => temp },
    selected: "minecraft/textures/block/stone.png",
    snapshot: () => calls.push(["snapshot"]),
    storeCanvas: () => calls.push(["save"]),
    $: () => ({ textContent: "" })
  });
  s.transformCanvas("flipH");
  assert.equal(original.width, 4);
  assert.equal(original.height, 2);
  assert.ok(calls.some(x => x[0] === "scale" && x[1] === -1));
  assert.ok(calls.some(x => x[0] === "save"));
});

test("library grouping cache is populated before first render", () => {
  assert.match(html, /const group=groupOf\(path\);assetGroups\[path\]=group/);
  assert.match(html, /assetGroupCounts\[group\]=\(assetGroupCounts\[group\]\|\|0\)\+1/);
  assert.match(html, /\(groups\[path\]\|\|groupOf\(path\)\)===selectedCategory/);
});

test("project search and sorting are applied before project cards render", () => {
  assert.match(html, /projects\.filter\(p=>!q\|\|\[p\.name,p\.edition,p\.version,p\.description\]/);
  assert.match(html, /sort==="name"\?a\.name\.localeCompare\(b\.name\)/);
  assert.match(html, /sort==="textures"\?Object\.keys\(b\.textures\|\|\{\}\)\.length/);
  assert.match(html, /lastOpened/);
});

test("editor helper controls are wired to actions", () => {
  for (const id of ["mirrorH", "mirrorV", "replaceColors", "outlinePixels", "ditherPixels", "recentColors", "copyTexture", "pasteTexture"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  for (const id of ["replaceColors", "outlinePixels", "ditherPixels"]) {
    assert.ok(html.includes('$("' + id + '").onclick='), "missing handler for " + id);
  }
});

test("flood fill marks pixels when enqueued to avoid duplicate queue entries", () => {
  const start = html.indexOf("function floodFill(");
  const end = html.indexOf("function setTool(", start);
  const body = html.slice(start, end);
  assert.match(body, /seen\[start\]=1/);
  assert.match(body, /!seen\[pos-1\]/);
  assert.match(body, /seen\[pos-1\]=1;queue\[tail\+\+\]=pos-1/);
  assert.match(body, /seen\[pos\+1\]=1;queue\[tail\+\+\]=pos\+1/);
});

test("export validation rejects missing texture data and invalid PNG payloads", () => {
  const s = sandboxFor(["validatePngData", "validatePackProject"]);
  assert.throws(() => s.validatePngData("data:image/png;base64,not-a-png"), /PNG|invalid|signature/i);
  assert.throws(() => s.validatePackProject({ name: "Bad", description: "Bad fixture", edition: "Java", version: "1.21.11", textures: { "minecraft/textures/block/stone.png": "data:image/png;base64,AAAA" } }), /PNG|invalid|texture/i);
});

test("colour replacement changes exact opaque RGB matches and preserves alpha", () => {
  const s = sandboxFor(["replaceImageColor"]);
  const image = { data: new Uint8ClampedArray([10, 20, 30, 255, 10, 20, 30, 0, 9, 20, 30, 255]) };
  const count = s.replaceImageColor(image, [10, 20, 30], [200, 150, 100]);
  assert.equal(count, 1);
  assert.deepEqual([...image.data], [200, 150, 100, 255, 10, 20, 30, 0, 9, 20, 30, 255]);
});

test("outline helper only fills transparent pixels adjacent to visible pixels", () => {
  const s = sandboxFor(["outlineTransparentEdges"]);
  const image = { width: 3, height: 3, data: new Uint8ClampedArray(36) };
  image.data.set([30, 40, 50, 255], (1 * 3 + 1) * 4);
  const count = s.outlineTransparentEdges(image, [255, 0, 0]);
  assert.equal(count, 4);
  assert.deepEqual([...image.data.slice(0, 4)], [0, 0, 0, 0]);
  assert.deepEqual([...image.data.slice((1 * 3) * 4, (1 * 3) * 4 + 4)], [255, 0, 0, 255]);
  assert.deepEqual([...image.data.slice((1 * 3 + 1) * 4, (1 * 3 + 1) * 4 + 4)], [30, 40, 50, 255]);
});

test("dither helper shades alternating visible pixels and leaves transparent pixels untouched", () => {
  const s = sandboxFor(["ditherShade"]);
  const image = { width: 2, height: 2, data: new Uint8ClampedArray([
    100, 100, 100, 255, 100, 100, 100, 0,
    100, 100, 100, 255, 100, 100, 100, 255
  ]) };
  const count = s.ditherShade(image, [0, 0, 0]);
  assert.equal(count, 2);
  assert.deepEqual([...image.data.slice(0, 4)], [50, 50, 50, 255]);
  assert.deepEqual([...image.data.slice(4, 8)], [100, 100, 100, 0]);
  assert.deepEqual([...image.data.slice(8, 12)], [100, 100, 100, 255]);
  assert.deepEqual([...image.data.slice(12, 16)], [50, 50, 50, 255]);
});

test("texture search index is built once and reused for filtering", () => {
  assert.match(html, /assetSearchIndex\[path\]=path\.toLowerCase\(\)/);
  assert.match(html, /\(index\[path\]\|\|path\.toLowerCase\(\)\)\.includes\(q\)/);
  assert.match(html, /setTimeout\(renderAssets,55\)/);
});

test("export validation rejects missing or array texture maps", () => {
  const s = sandboxFor(["validatePackProject"]);
  const base = { name: "Pack", description: "Test", edition: "Java", version: "1.21.11" };
  assert.throws(() => s.validatePackProject({ ...base, textures: null }), /texture map/i);
  assert.throws(() => s.validatePackProject({ ...base, textures: [] }), /texture map/i);
});

test("project search supports edition and version as well as project name", () => {
  assert.match(html, /\[p\.name,p\.edition,p\.version,p\.description\]/);
  assert.match(html, /projectSearch/);
  assert.match(html, /projectSort/);
});

test("shape renderer supports inclusive filled rectangles and ellipse outlines", () => {
  const calls = [];
  const ctx = { strokeRect: (...a) => calls.push(["strokeRect", ...a]), fillRect: (...a) => calls.push(["fillRect", ...a]), beginPath: () => calls.push(["beginPath"]), ellipse: (...a) => calls.push(["ellipse", ...a]), stroke: () => calls.push(["stroke"]) };
  const s = sandboxFor(["drawMirroredShape"], {
    canvas: () => ({ getContext: () => ctx, width: 8, height: 8 }),
    mirrorTransforms: () => [{ x: 0, y: 0 }],
    applyMirror: p => p,
    $: id => ({ value: id === "paintColor" ? "#7fb34d" : "1" })
  });
  s.drawMirroredShape({x:1,y:2},{x:4,y:5},"rectFill");
  assert.deepEqual(calls.find(x=>x[0]==="fillRect"),["fillRect",1,2,4,4]);
  calls.length=0;
  s.drawMirroredShape({x:1,y:2},{x:4,y:5},"ellipse");
  assert.ok(calls.some(x=>x[0]==="ellipse"&&x[1]===3&&x[2]===4&&x[3]===2&&x[4]===2));
});

test("Bedrock export validation reports unmapped textures clearly", () => {
  const s = sandboxFor(["validatePackProject"], { bedrockTextureInfo: () => null });
  const png = makePngDataUrl();
  assert.throws(() => s.validatePackProject({name:"Bedrock",description:"",edition:"Bedrock",version:"1.21.11",textures:{"minecraft/textures/block/unknown.png":png}}), /Unsupported Bedrock texture mapping/);
});

test("PNG validator rejects invalid IHDR compression settings", () => {
  const png = makePngDataUrl();
  const bytes = Buffer.from(png.split(",")[1], "base64");
  bytes[26] = 1;
  const crc32 = (data) => { let crc=0xffffffff; for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)} return (crc^0xffffffff)>>>0; };
  const crc = crc32(bytes.subarray(12, 29));
  bytes.writeUInt32BE(crc,29);
  const bad = "data:image/png;base64,"+bytes.toString("base64");
  const s = sandboxFor(["pngCrc32","validatePngData"]);
  assert.throws(() => s.validatePngData(bad,"bad IHDR"), /colour format|compression settings/);
});

test("filled ellipse tool is exposed, rendered and committed on pointer release", () => {
  assert.match(html, /data-tool="ellipseFill"/);
  assert.match(html, /tool==="ellipseFill"\)ctx\.fill\(\)/);
  assert.match(html, /paintTool==="ellipseFill"/);
});
test("library profiling command has bounded inputs and reports median and p95", () => {
  const script = readFileSync(new URL("../scripts/profile-library.mjs", import.meta.url), "utf8");
  assert.match(script, /TEXTUREFORGE_PROFILE_SIZES/);
  assert.match(script, /TEXTUREFORGE_PROFILE_ROUNDS/);
  assert.match(script, /medianMs/);
  assert.match(script, /p95Ms/);
  assert.match(script, /speedRatio/);
});

test("export destination validation rejects unsafe Bedrock atlas paths", () => {
  const s = sandboxFor(["pngCrc32", "validatePngData", "validatePackProject"], {
    bedrockTextureInfo: () => ({ path: "../outside", atlas: "terrain", key: "bad" })
  });
  assert.throws(() => s.validatePackProject({
    name: "Bad Bedrock", description: "", edition: "Bedrock", version: "1.21.11",
    textures: { "minecraft/textures/block/stone.png": makePngDataUrl() }
  }), /Unsafe export destination/);
});

test("editor shortcut reference documents all supported tool and history bindings", () => {
  assert.match(html, /Shift\+R filled rectangle/);
  assert.match(html, /Shift\+O filled ellipse/);
  assert.match(html, /Ctrl\/Cmd\+Shift\+Z or Ctrl\/Cmd\+Y redo/);
  assert.match(html, /Hold Space and drag to pan/);
});
test("filled shapes are reachable from keyboard shortcuts", () => {
  const script = html.slice(html.indexOf('<script type="module">') + 22, html.lastIndexOf("</script>"));
  assert.match(script, /"shift\+r":"rectFill"/);
  assert.match(script, /"shift\+o":"ellipseFill"/);
  assert.match(script, /let toolKey=e\.shiftKey\?"shift\+"\+k:k/);
});
test("active drawing tool exposes its selected state to assistive technology", () => {
  const start = html.indexOf("function setTool(");
  const end = html.indexOf("function showSelected(", start);
  assert.notEqual(start, -1);
  assert.match(html.slice(start, end), /setAttribute\("aria-pressed",String\(active\)\)/);
});
test("recent colour swatches have descriptive accessible names", () => {
  assert.match(html, /aria-label="Set brush colour to /);
});

test("editor controls publish their keyboard shortcuts through aria-keyshortcuts", () => {
  for (const [tool, key] of Object.entries({brush:"B",eraser:"E",fill:"G",line:"L",rect:"R",rectFill:"Shift+R",ellipse:"O",ellipseFill:"Shift+O",picker:"I"})) {
    assert.match(html, new RegExp('data-tool="' + tool + '" aria-keyshortcuts="' + key.replace("+","\\+") + '"'));
  }
  assert.match(html, /id="undoPaint" aria-keyshortcuts="Control\+Z Meta\+Z"/);
  assert.match(html, /id="redoPaint" aria-keyshortcuts="Control\+Shift\+Z Meta\+Shift\+Z Control\+Y Meta\+Y"/);
});
test("drawing tool selected state is initialized for the default brush", () => {
  const brush = html.match(/<button data-tool="brush"[^>]*>/)?.[0] || "";
  assert.match(brush, /aria-pressed="true"/);
  const start = html.indexOf("function setTool(");
  const end = html.indexOf("function showSelected(", start);
  assert.match(html.slice(start, end), /setAttribute\("aria-pressed",String\(active\)\)/);
});

test("every drawing tool exposes its current pressed state", () => {
  const toolbar = html.slice(html.indexOf('<div class="painttools" role="toolbar" aria-label="Texture editing tools">'), html.indexOf("</div></section>", html.indexOf('<div class="painttools" role="toolbar" aria-label="Texture editing tools">')));
  assert.equal((toolbar.match(/data-tool=/g) || []).length, 10);
  assert.equal((toolbar.match(/data-tool="[^"]+"[^>]*aria-pressed=/g) || []).length, 10);
  const brush = toolbar.match(/<button data-tool="brush"[^>]*>/)?.[0] || "";
  assert.match(brush, /aria-pressed="true"/);
  assert.match(toolbar, /data-tool="ellipseFill" aria-keyshortcuts="Shift\+O" aria-pressed="false"/);
});

test("grayscale and invert filters preserve alpha and skip transparent pixels", () => {
  const s = sandboxFor(["adjustImageColors"]);
  const image = { data: new Uint8ClampedArray([100, 150, 200, 255, 12, 34, 56, 0]) };
  assert.equal(s.adjustImageColors(image, "grayscale"), 1);
  assert.deepEqual([...image.data], [143, 143, 143, 255, 12, 34, 56, 0]);
  assert.equal(s.adjustImageColors(image, "invert"), 1);
  assert.deepEqual([...image.data], [112, 112, 112, 255, 12, 34, 56, 0]);
});
test("pixel filter buttons are visible and wired to their image transform", () => {
  for (const id of ["grayscalePixels", "invertPixels"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.ok(html.includes('$(id).onclick='));
  }
  assert.match(html, /adjustImageColors\(im,mode\)/);
});

test("selection tool supports marquee, bounded movement, delete and escape", () => {
  assert.match(html, /data-tool="select"/);
  assert.match(html, /paintTool==="select"/);
  assert.match(html, /selectionPixels/);
  assert.match(html, /Math\.max\(0,Math\.min\(canvas\(\)\.width-selectionPixels\.width/);
  assert.match(html, /k==="escape"&&selectionRect/);
  assert.match(html, /k==="delete"&&selectionRect/);
});
test("batch export validates each project and writes uniquely named pack files", () => {
  assert.match(html, /id="exportAll"/);
  assert.match(html, /validatePackProject\(p\)/);
  assert.match(html, /TextureForge-all-projects\.zip/);
  assert.match(html, /used\.has\(key\)/);
});
test("local recovery restore is available and does not silently replace current projects", () => {
  assert.match(html, /id="restoreRecovery"/);
  assert.match(html, /Restore \"\+recovered\.length/);
  assert.match(html, /Current projects will be replaced/);
  assert.match(html, /if\(!saved\.length&&projects\.length\)await writeDatabase\(projectDb,"projects",projects\)/);
});
test("pack metadata rejects control characters in names and descriptions", () => {
  const s = sandboxFor(["validatePackProject"]);
  const base = { edition: "Java", name: "Pack", description: "", version: "1.21.11", textures: { "minecraft/textures/block/stone.png": makePngDataUrl() } };
  assert.throws(() => s.validatePackProject({ ...base, name: "Bad" + String.fromCharCode(0) + "Name" }), /control characters/);
  assert.throws(() => s.validatePackProject({ ...base, description: "Bad" + String.fromCharCode(1) + "Description" }), /control characters/);
});
test("selection pointer cancellation restores its original marquee bounds", () => {
  assert.match(html, /if\(selectionMoving&&selectionMoveOrigin&&selectionRect\)selectionRect=\{x:selectionMoveOrigin\.x,y:selectionMoveOrigin\.y/);
  assert.match(html, /selectionMoveOrigin=null;drawSelection\(\)/);
  assert.match(html, /if\(paintDown&&paintTool!=="select"\)/);
});
test("desktop window minimum size permits the compact responsive editor layout", () => {
  const config = readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8");
  assert.match(config, /"minWidth": 640/);
  assert.match(config, /"minHeight": 520/);
});

test("batch export skips empty projects and stays enabled after project changes", () => {
  assert.match(html, /projects\.filter\(p=>p&&p\.textures&&Object\.keys\(p\.textures\)\.length\)/);
  assert.match(html, /toast\("Exported "\+exportable\.length/);
  assert.match(html, /function render\(\)\{\$\("exportAll"\)\.disabled=!projects\.length/);
});

test("undo and redo clear stale selection overlays after restoring canvas snapshots", () => {
  const start = html.indexOf("function drawSnapshot(");
  const end = html.indexOf("function storeCanvas(", start);
  assert.match(html.slice(start, end), /clearSelection\(\)/);
});

test("project storage normalization migrates legacy arrays and older project shapes", () => {
  const s = sandboxFor(["normalizeProjectCollection"]);
  const png = makePngDataUrl();
  const normalized = s.normalizeProjectCollection([
    { id: "legacy-1", name: "  Old pack  ", edition: "Bedrock", textures: { "minecraft/textures/block/stone.png": png }, created: 12 },
    { name: "", edition: "unknown", version: "", description: 9, textures: [] },
    null,
    { id: "legacy-1", name: "duplicate", textures: {} }
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].name, "Old pack");
  assert.equal(normalized[0].edition, "Bedrock");
  assert.equal(normalized[0].version, "1.21.11");
  assert.equal(normalized[0].textures["minecraft/textures/block/stone.png"], png);
  assert.equal(normalized[1].name, "Untitled Pack");
  assert.equal(normalized[1].edition, "Java");
  assert.deepEqual(Object.keys(normalized[1].textures), []);
  assert.equal(s.normalizeProjectCollection({ projects: [{ id: "wrapped", name: "Wrapped", textures: {} }] }).length, 1);
});

test("project storage normalization safely handles corrupt and partial data", () => {
  const s = sandboxFor(["normalizeProjectCollection"]);
  assert.equal(s.normalizeProjectCollection(null).length, 0);
  assert.equal(s.normalizeProjectCollection("not stored data").length, 0);
  assert.equal(Object.keys(s.normalizeProjectCollection([{ id: "bad", textures: { "x": 42, "y": "not-a-png" } }])[0].textures).length, 0);
  assert.equal(s.normalizeProjectCollection([{ id: "ok", name: "Good", textures: {} }])[0].id, "ok");
});

test("IndexedDB writes resolve only after transaction completion and reject aborts", async () => {
  const s = sandboxFor(["writeDatabase"]);
  let complete;
  const store = { put: (value, key) => { assert.equal(key, "projects"); assert.equal(value.length, 1); } };
  const db = { transaction: (name, mode) => {
    assert.equal(name, "state"); assert.equal(mode, "readwrite");
    const tx = { objectStore: () => store, oncomplete: null, onerror: null, onabort: null };
    complete = () => tx.oncomplete();
    return tx;
  }};
  let settled = false;
  const pending = s.writeDatabase(db, "projects", [{}]).then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  complete();
  await pending;
  assert.equal(settled, true);
  let abort;
  const failedDb = { transaction: () => {
    const tx = { objectStore: () => ({ put() {} }), oncomplete: null, onerror: null, onabort: null, error: new Error("QuotaExceededError") };
    abort = () => tx.onabort();
    return tx;
  }};
  const failed = s.writeDatabase(failedDb, "projects", []);
  await Promise.resolve();
  const rejected = assert.rejects(failed, /QuotaExceededError/);
  abort();
  await rejected;
});
test("storage save failures have a persistent accessible warning surface", () => {
  assert.match(html, /id="storageNotice" class="storage-notice" hidden role="status"/);
  assert.match(html, /setStorageNotice\("Project save failed/);
  assert.match(html, /data-state="error"/);
  assert.match(html, /await writeDatabase\(projectDb,"projects",snapshot\)/);
  assert.match(html, /storageWriteQueue=storageWriteQueue\.then\(async\(\)=>/);
});

test("project save and load round-trip preserves normalized project data", async () => {
  const s = sandboxFor(["writeDatabase", "readDatabase", "normalizeProjectCollection"]);
  const values = new Map(), db = {
    transaction: () => {
      const tx = {
        objectStore: () => ({
          put: (value, key) => values.set(key, structuredClone(value)),
          get: key => {
            const request = { result: undefined, onsuccess: null, onerror: null };
            queueMicrotask(() => { request.result = structuredClone(values.get(key)); request.onsuccess?.(); });
            return request;
          }
        }),
        oncomplete: null, onerror: null, onabort: null
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    }
  };
  const original = [{ id: "round-trip", name: "Round trip", edition: "Java", version: "1.21.11", description: "Storage test", textures: { "minecraft/textures/block/stone.png": makePngDataUrl() }, created: 123 }];
  await s.writeDatabase(db, "projects", original);
  const loaded = await s.readDatabase(db, "projects");
  assert.equal(JSON.stringify(s.normalizeProjectCollection(loaded)), JSON.stringify(s.normalizeProjectCollection(original)));
});

test("editor toolbar and canvas expose semantic accessibility information", () => {
  assert.match(html, /class="painttools" role="toolbar" aria-label="Texture editing tools"/);
  assert.match(html, /id="paintCanvas"[^>]*aria-describedby="canvasHelp" tabindex="0"/);
  assert.match(html, /id="canvasInfo" role="status" aria-live="polite"/);
  assert.match(html, /id="paintColor"[^>]*aria-label="Brush colour"/);
  assert.match(html, /id="brushSize"[^>]*aria-label="Brush size in pixels"/);
  assert.match(html, /id="search" type="search" aria-label="Search vanilla textures"/);
});

test("texture categories and assets expose their selected state", () => {
  assert.match(html, /aria-label","Texture categories"/);
  assert.match(html, /data-cat="\'\+c\+\'" aria-pressed="/);
  assert.match(html, /data-asset="\'\+a\+\'" aria-pressed="/);
  assert.match(html, /id="gridPaint" aria-pressed="false"/);
});

test("selection can be nudged with arrow keys and shift for larger steps", () => {
  const start = html.indexOf('document.addEventListener("keydown",e=>{let tag');
  const end = html.indexOf('});', start);
  const handler = html.slice(start, end);
  assert.match(handler, /"arrowleft","arrowright","arrowup","arrowdown"/);
  assert.match(handler, /e\.shiftKey\?10:1/);
  assert.match(handler, /selectionMoveOrigin/);
  assert.match(handler, /Math\.max\(0,Math\.min\(maxX/);
});

test("help dialog documents selection keyboard movement and Java/Bedrock export limits", () => {
  const start = html.indexOf('<section class="tf-modal" id="helpDialog"');
  const end = html.indexOf('<section class="tf-modal" id="settingsDialog"', start);
  const help = html.slice(start, end);
  assert.match(help, /arrow keys to nudge it one pixel/);
  assert.match(help, /Shift to move ten pixels/);
  assert.match(help, /Bedrock.*atlas definitions/);
  assert.match(help, /Export backup/);
  assert.match(help, /not been verified in a live Minecraft installation/);
});

test("settings persist welcome visibility and destructive-action confirmation", () => {
  assert.match(html, /id="showWelcomeSetting" type="checkbox"/);
  assert.match(html, /id="confirmDestructive" type="checkbox"/);
  assert.match(html, /showWelcome:typeof p\.showWelcome==="boolean"\?p\.showWelcome/);
  assert.match(html, /confirmDestructive:p\.confirmDestructive!==false/);
  assert.match(html, /readPreferences\(\)\.confirmDestructive\|\|await customConfirm\("Delete /);
  assert.match(html, /readPreferences\(\)\.confirmDestructive&&!await customConfirm\("Clear this texture/);
  assert.match(html, /"textureforge\.preferences\.v1",JSON\.stringify\(prefs\)/);
  assert.match(html, /settingsStatus.*role="status"/);
});

test("settings restore sensible Java 1.21.11 defaults and quick-start preference", () => {
  assert.match(html, /defaultVersion.*value="1\.21\.11"/);
  assert.match(html, /defaultEdition.*option>Java/);
  assert.match(html, /showWelcomeSetting"\)\.checked=true/);
  assert.match(html, /confirmDestructive"\)\.checked=true/);
  assert.match(html, /welcomeGuide"\)\.hidden=!p\.showWelcome/);
});

test("asset filtering reuses the same result for unchanged category and query across pagination renders", () => {
  const s = sandboxFor(["createAssetFilter", "groupOf"], {});
  const filter = s.createAssetFilter();
  const paths = ["minecraft/textures/block/stone.png", "minecraft/textures/item/apple.png", "minecraft/textures/block/dirt.png"];
  const groups = Object.create(null), index = Object.create(null);
  const first = filter(paths, groups, index, "Blocks", "");
  assert.deepEqual([...first], [paths[0], paths[2]]);
  const second = filter(paths, groups, index, "Blocks", "");
  assert.equal(second, first, "same query should reuse the filtered result");
  assert.equal(second, first, "pagination rerender should reuse the cached filtered array");
  const search = filter(paths, groups, index, "Blocks", "dirt");
  assert.deepEqual([...search], [paths[2]]);
  const otherCategory = filter(paths, groups, index, "Items", "");
  assert.deepEqual([...otherCategory], [paths[1]]);
  const changedPaths = [...paths];
  assert.deepEqual([...filter(changedPaths, groups, index, "Blocks", "")], [paths[0], paths[2]], "new asset index must invalidate cached results");
});

test("asset filter is case-insensitive and searches normalized texture paths", () => {
  const s = sandboxFor(["createAssetFilter", "groupOf"]);
  const filter = s.createAssetFilter();
  const paths = ["minecraft/textures/block/Polished_Granite.png", "minecraft/textures/item/Golden_Apple.png"];
  const groups = { [paths[0]]: "Blocks", [paths[1]]: "Items" };
  const index = { [paths[0]]: paths[0].toLowerCase(), [paths[1]]: paths[1].toLowerCase() };
  assert.deepEqual([...filter(paths, groups, index, "All textures", "GOLDEN")], [paths[1]]);
  assert.deepEqual([...filter(paths, groups, index, "Blocks", "POLISHED_GRANITE")], [paths[0]]);
});

test("texture library search announces updated result counts to assistive technology", () => {
  assert.match(html, /id="search" type="search" aria-label="Search vanilla textures" aria-controls="assetlist" aria-describedby="assetStats"/);
  assert.match(html, /id="assetStats" role="status" aria-live="polite" aria-atomic="true"/);
  const start = html.indexOf("function renderAssets()");
  const end = html.indexOf("function ", start + 10);
  assert.notEqual(start, -1);
  assert.match(html.slice(start, end), /\$\("assetStats"\)\.textContent=/);
});

test("keyboard focus remains visible across controls and motion respects reduced-motion preferences", () => {
  assert.match(html, /button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible\{outline:3px solid #d5ff9b;outline-offset:3px\}/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{[^}]*animation-duration:\.01ms!important;animation-iteration-count:1!important;transition-duration:\.01ms!important/);
});


test("preference reader restores defaults, normalizes saved values and tolerates corrupt storage", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value))
  };
  const s = sandboxFor(["readPreferences"], { localStorage: storage });
  assert.deepEqual(JSON.parse(JSON.stringify(s.readPreferences())), {
    edition: "Java", version: "1.21.11", exportNaming: "project",
    showWelcome: true, confirmDestructive: true
  });
  values.set("textureforge.preferences.v1", JSON.stringify({
    edition: "Bedrock", version: "1.21.11", exportNaming: "project-version",
    showWelcome: false, confirmDestructive: false
  }));
  assert.deepEqual(JSON.parse(JSON.stringify(s.readPreferences())), {
    edition: "Bedrock", version: "1.21.11", exportNaming: "project-version",
    showWelcome: false, confirmDestructive: false
  });
  values.set("textureforge.preferences.v1", "{invalid json");
  assert.deepEqual(JSON.parse(JSON.stringify(s.readPreferences())), {
    edition: "Java", version: "1.21.11", exportNaming: "project",
    showWelcome: true, confirmDestructive: true
  });
  values.set("textureforge.preferences.v1", JSON.stringify({
    edition: "unknown", version: 42, exportNaming: "unknown",
    showWelcome: "false", confirmDestructive: 0
  }));
  assert.deepEqual(JSON.parse(JSON.stringify(s.readPreferences())), {
    edition: "Java", version: "1.21.11", exportNaming: "project",
    showWelcome: true, confirmDestructive: true
  });
});


test("pack export filenames sanitize unsafe characters and fall back for empty names", () => {
  const s = sandboxFor(["safePackFilename"]);
  assert.equal(s.safePackFilename("  My Pack / v1.21.11  "), "My-Pack-v1-21-11");
  assert.equal(s.safePackFilename("../Stone Texture.png"), "Stone-Texture-png");
  assert.equal(s.safePackFilename("Pack__-v1"), "Pack__-v1");
  assert.equal(s.safePackFilename("###"), "TextureForge-Pack");
  assert.equal(s.safePackFilename(""), "TextureForge-Pack");
  assert.equal(s.safePackFilename(null), "TextureForge-Pack");
  for (const name of ["My Pack / v1.21.11", "../Stone Texture.png", "###", ""]) {
    assert.doesNotMatch(s.safePackFilename(name), /[\\/]/, "export filename must not contain path separators");
  }
});

test("recent project sorting is stable, non-mutating and supports opened, updated, name and edit-count order", () => {
  const s = sandboxFor(["sortRecentProjects"]);
  const items = [
    { id: "a", name: "Oak", lastOpened: 10, updated: 40, textures: { a: "1" } },
    { id: "b", name: "Birch", lastOpened: 30, updated: 20, textures: { a: "1", b: "2", c: "3" } },
    { id: "c", name: "Stone", lastOpened: 20, updated: 50, textures: {} }
  ];
  assert.deepEqual([...s.sortRecentProjects(items, "recent")].map(p => p.id), ["b", "c", "a"]);
  assert.deepEqual([...s.sortRecentProjects(items, "updated")].map(p => p.id), ["c", "a", "b"]);
  assert.deepEqual([...s.sortRecentProjects(items, "name")].map(p => p.id), ["b", "a", "c"]);
  assert.deepEqual([...s.sortRecentProjects(items, "textures")].map(p => p.id), ["b", "a", "c"]);
  assert.deepEqual(items.map(p => p.id), ["a", "b", "c"], "sorting must not mutate the source project list");
});

test("recent cards expose sorting, custom texture mosaics and original bundled fallbacks", () => {
  assert.match(html, /id="recentSort" aria-label="Sort recent projects"/);
  assert.match(html, /class="recent-mosaic" aria-label="Edited texture previews"/);
  assert.match(html, /class="recent-mosaic" aria-label="Original block previews"/);
  for (const asset of ["grass-block.svg", "stone.svg", "oak-planks.svg", "diamond-ore.svg", "sand.svg", "bricks.svg", "lapis-ore.svg", "spruce-planks.svg"]) {
    assert.ok(html.includes("/src/assets/previews/" + asset), "missing preview reference " + asset);
  }
  assert.match(html, /\$\("recentSort"\)\.onchange=render/);
});

test("phone editor toolbar uses responsive tool grids and keeps project settings reachable", () => {
  assert.match(html, /@media\(max-width:620px\)[\s\S]*?\.editor \.painttools \.tool-group-drawing\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(html, /@media\(max-width:390px\)[\s\S]*?\.editor \.painttools \.tool-group-drawing\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(html, /\.editor \.side\.right\{padding:12px\}/);
});


test("empty home prioritizes the bundled block showcase on desktop and hides project-only dashboard controls", () => {
  assert.match(html, /id="emptyHome" aria-labelledby="emptyHomeTitle" hidden/);
  assert.match(html, /id="dashStats"/);
  assert.match(html, /\$\("welcomeGuide"\)\.hidden=!hasProjects\|\|!readPreferences\(\)\.showWelcome;\$\("emptyHome"\)\.hidden=hasProjects;\$\("dashStats"\)\.hidden=!hasProjects/);
  assert.match(html, /#home \.empty-home\{display:grid;grid-template-columns:minmax\(250px,\.82fr\) minmax\(420px,1\.18fr\)/);
  assert.match(html, /#home \.block-showcase\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(html, /#home \.empty-home\[hidden\],#home \.dash-stats\[hidden\]/);
  assert.match(html, /#home \.project-toolbar\[hidden\]/);
});

test("backup, recovery and batch export actions live in Settings rather than the crowded global header", () => {
  const header = html.slice(html.indexOf('<header class="top">'), html.indexOf("</header>"));
  const settingsStart = html.indexOf('<section class="tf-modal" id="settingsDialog"');
  const settings = html.slice(settingsStart, html.indexOf('<section class="mc-panel"', settingsStart));
  for (const id of ["backupExport", "backupImport", "restoreRecovery", "exportAll"]) {
    assert.doesNotMatch(header, new RegExp('id="' + id + '"'));
    assert.match(settings, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /\$\("exportAll"\)\.hidden=!projects\.length/);
  assert.match(html, /\$\("backupExport"\)\.hidden=!projects\.length/);
  assert.match(html, /\$\("restoreRecovery"\)\.hidden=!hasRecovery/);
});


test("square TF branding uses one responsive mark in the header", () => {
  assert.match(html, /class="brand-mark"[^>]+textureforge-mark\.svg/);
  assert.match(html, /rel="icon"[^>]+textureforge-mark\.svg/);
  assert.doesNotMatch(html, /textureforge-wordmark|brand-wordmark/);
  assert.match(html, /\.brand-mark\{display:block;width:46px;height:46px/);
});

test("0.4.0 release metadata stays aligned across npm, Tauri and Cargo", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const tauri = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const cargo = readFileSync(new URL("../src-tauri/Cargo.toml", import.meta.url), "utf8");
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(pkg.version, "0.4.0");
  assert.equal(tauri.version, pkg.version);
  assert.match(cargo, new RegExp('version = "' + pkg.version + '"'));
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[""].version, pkg.version);
});


test("editor workspace has clear toolbar tiers, framed canvas, inventory slots and grouped settings", () => {
  assert.match(html, /\.editor \.painttools \.tool-group\{display:flex;align-content:flex-start/);
  assert.match(html, /\.editor \.canvasarea:before\{content:"";position:absolute;inset:14px;border:2px dashed/);
  assert.match(html, /\.editor \.side\.left \.asset\{display:flex;flex-direction:column/);
  assert.match(html, /\.editor>\.side\.right label\{display:block;width:100%;margin:0;padding:10px 8px/);
  assert.match(html, /@media\(max-width:760px\)[\s\S]*?\.editor \.painttools\{grid-template-columns:1fr 1fr/);
  assert.match(html, /@media\(max-width:420px\)[\s\S]*?\.editor \.painttools\{grid-template-columns:1fr/);
});

test("square TF artwork is the only brand mark across header, favicon and Tauri", () => {
  const logo = readFileSync(new URL("../src/assets/branding/textureforge-mark.svg", import.meta.url), "utf8");
  const nativeLogo = readFileSync(new URL("../src-tauri/icons/icon.svg", import.meta.url), "utf8");
  assert.equal(nativeLogo, logo, "Tauri source icon must match the browser brand artwork");
  assert.match(html, /rel="icon"[^>]+textureforge-mark\.svg/);
  assert.match(html, /class="brand-mark"[^>]+textureforge-mark\.svg/);
  assert.doesNotMatch(html, /textureforge-wordmark|brand-wordmark/);
  assert.match(logo, /#ffdc22/i);
  assert.match(logo, /#2699f5/i);
  assert.doesNotMatch(logo, /<rect[^>]+(?:fill="#000000"|fill="black")/i, "transparent logo must not add an opaque black background");
  assert.doesNotMatch(logo, /<rect[^>]+width="1170"[^>]+height="1170"/i, "logo canvas must remain transparent");
});

 
test("dialogs, settings and Minecraft integration use clear grouped hierarchy", () => {
  const helpStart = html.indexOf('<section class="tf-modal" id="helpDialog"');
  const settingsStart = html.indexOf('<section class="tf-modal" id="settingsDialog"');
  const help = html.slice(helpStart, settingsStart);
  const settings = html.slice(settingsStart, html.indexOf('<section class="mc-panel"', settingsStart));
  const minecraft = html.slice(html.indexOf('id="mcPanel"'), html.indexOf('id="home"'));
  assert.match(help, /class="dialog-section" aria-labelledby="helpFlowTitle"/);
  assert.match(help, /helpKeysTitle/);
  assert.match(help, /helpExportTitle/);
  assert.match(settings, /settingsDefaultsTitle/);
  assert.match(settings, /settingsDataTitle/);
  assert.match(settings, /settingsBehaviourTitle/);
  assert.match(minecraft, /mcPanelTitle/);
  assert.match(minecraft, /mcInstallTitle/);
  assert.match(minecraft, /mcAccountTitle/);
  assert.match(html, /\.mc-panel\{max-height:min\(82vh,760px\);overflow-y:auto/);
});

test("project home explicitly distinguishes empty, one-project and many-project states", () => {
  assert.match(html, /<main id="home" data-project-state="empty" data-visible-projects="0">/);
  assert.match(html, /id="projectStateHint" class="project-state-hint" hidden/);
  assert.match(html, /dataset\.projectState=projects\.length===0\?"empty":projects\.length===1\?"one":"many"/);
  assert.match(html, /ONE PROJECT · Your workspace is focused on this pack/);
  assert.match(html, /#home\[data-project-state="one"\] #projects \.card\{display:grid/);
  assert.match(html, /#home\[data-project-state="many"\] #projects\{grid-template-columns:repeat\(auto-fill/);
});

test("dialogs and Minecraft panel remain usable on narrow phone viewports", () => {
  assert.match(html, /@media\(max-width:760px\)[\s\S]*?\.mc-panel\{position:fixed;inset:68px 9px auto/);
  assert.match(html, /@media\(max-width:760px\)[\s\S]*?\.mc-panel\{position:fixed;inset:68px 9px auto/);
  assert.match(html, /@media\(max-width:420px\)[\s\S]*?\.settings-data-actions\{grid-template-columns:1fr\}/);
  assert.match(html, /\.tf-modal \.dialog-actions\{border:/);
});


test("0.4.0 README documents real screenshot coverage without inventing image assets", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /^# TextureForge 0\.4\.0/m);
  assert.match(readme, /^## Screenshots$/m);
  assert.match(readme, /Home:/);
  assert.match(readme, /Editor:/);
  assert.match(readme, /Dialogs:/);
  assert.match(readme, /Responsive layout:/);
  assert.match(readme, /no captured application screenshots committed/);
});

test("0.4.0 changelog accurately describes the shipped interface and verification limits", () => {
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  assert.match(changelog, /^## 0\.4\.0 — Minecraft workspace and release polish/m);
  assert.match(changelog, /single-project and multi-project home states/);
  assert.match(changelog, /Minecraft integration panel/);
  assert.match(changelog, /Windows installer build and upload/);
  assert.match(changelog, /still require real-device verification/);
  assert.doesNotMatch(changelog.slice(0, changelog.indexOf("## 0.3.0")), /horizontal wordmark/);
});

test("final release design sweep retains the black, green and Monocraft visual system", () => {
  assert.match(html, /0\.4\.0 release sweep: consistent Minecraft-black surfaces/);
  assert.match(html, /--green:#55FF55/);
  assert.match(html, /font-family:"Monocraft"/);
  assert.match(html, /button\.primary,\.texture-actions #export\{background:#55FF55/);
  assert.match(html, /\.card:hover,\.block-tile:hover\{border-color:#55FF55;transform:none/);
});

test("all select controls use custom Minecraft listbox popups and preserve native value state", () => {
  assert.doesNotMatch(html, /<select(?![^>]*class="tf-native-select")[^>]*>/);
  assert.match(html, /function initCustomSelects\(\)/);
  assert.match(html, /role","combobox"/);
  assert.match(html, /role","listbox"/);
  assert.match(html, /tf-select-option/);
  assert.match(html, /new MutationObserver\(\(\)=>syncCustomSelect/);
});
test("help and settings use custom modal surfaces rather than native dialog elements", () => {
  assert.doesNotMatch(html, /<dialog\b|\.showModal\s*\(/);
  assert.match(html, /class="tf-modal" id="helpDialog" role="dialog" aria-modal="true"/);
  assert.match(html, /class="tf-modal" id="settingsDialog" role="dialog" aria-modal="true"/);
  assert.match(html, /function openPopup\(id\)/);
  assert.match(html, /function closePopup\(id\)/);
});
test("confirmations and text prompts never invoke browser-native confirm or prompt", () => {
  assert.doesNotMatch(html, /\b(?:window\.)?confirm\s*\(|\b(?:window\.)?prompt\s*\(/);
  assert.match(html, /function customConfirm\(message/);
  assert.match(html, /function customPrompt\(message/);
  assert.match(html, /await customConfirm\(/);
  assert.match(html, /await customPrompt\(/);
});
test("brush colour uses the custom Minecraft palette and hex editor, not the native colour chooser", () => {
  assert.match(html, /id="paintColor" type="hidden"/);
  assert.match(html, /id="paintColorPopup"/);
  assert.match(html, /id="paintColorGrid"/);
  assert.match(html, /id="paintColorHex"/);
  assert.doesNotMatch(html, /id="paintColor" type="color"/);
});
test("native title tooltips are migrated to the custom tooltip surface", () => {
  assert.match(html, /function initCustomTooltips\(\)/);
  assert.match(html, /el\.removeAttribute\("title"\)/);
  assert.match(html, /id="tfTooltip"/);
});
