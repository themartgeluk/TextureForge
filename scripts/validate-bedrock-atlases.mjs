import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const terrain = JSON.parse(readFileSync(new URL("../src/bedrock/terrain_texture.json", import.meta.url), "utf8"));
const items = JSON.parse(readFileSync(new URL("../src/bedrock/item_texture.json", import.meta.url), "utf8"));

function inspectAtlas(name, atlas, minimumKeys) {
  assert.equal(typeof atlas.resource_pack_name, "string", name + ": resource_pack_name must be a string");
  assert.equal(typeof atlas.texture_name, "string", name + ": texture_name must be a string");
  assert.ok(atlas.texture_data && typeof atlas.texture_data === "object" && !Array.isArray(atlas.texture_data), name + ": texture_data must be an object");
  const keys = Object.keys(atlas.texture_data);
  assert.ok(keys.length >= minimumKeys, name + ": unexpectedly few vanilla atlas keys (" + keys.length + ")");
  for (const [key, entry] of Object.entries(atlas.texture_data)) {
    assert.ok(key.length > 0 && !/[\\/]/.test(key), name + ": invalid atlas key " + key);
    const values = Array.isArray(entry?.textures) ? entry.textures : [entry?.textures];
    assert.ok(values.length > 0, name + ": atlas entry " + key + " has no texture references");
    for (const value of values) {
      const path = typeof value === "string" ? value : value?.path;
      assert.equal(typeof path, "string", name + ": invalid texture reference in " + key);
      assert.ok(path.startsWith("textures/"), name + ": texture reference must be pack-relative: " + path);
      assert.ok(!path.includes("..") && !path.includes("\\\\"), name + ": unsafe texture reference " + path);
    }
  }
  return { keys: keys.length, variants: Object.values(atlas.texture_data).reduce((sum, entry) => sum + (Array.isArray(entry.textures) ? entry.textures.length : 1), 0) };
}

const terrainStats = inspectAtlas("terrain_texture.json", terrain, 1300);
const itemStats = inspectAtlas("item_texture.json", items, 480);
console.log("Bedrock atlas JSON validated:", terrainStats, itemStats);
