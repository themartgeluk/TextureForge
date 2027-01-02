import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("TF logo keeps its yellow T and blue F on a transparent canvas", () => {
  const mark = read("../src/assets/branding/textureforge-mark.svg");
  assert.match(mark, /fill="#ffdc22"/i);
  assert.match(mark, /fill="#2699f5"/i);
  assert.doesNotMatch(mark, /<rect[^>]+(?:fill="#000000"|fill="black")/i);
  assert.doesNotMatch(mark, /<rect[^>]+width="1170"[^>]+height="1170"/i);
});

test("favicon, header and generated desktop icon use the same transparent TF mark", () => {
  const mark = read("../src/assets/branding/textureforge-mark.svg");
  const appIcon = read("../src-tauri/icons/icon.svg");
  const html = read("../index.html");
  assert.equal(appIcon, mark);
  assert.match(html, /rel="icon"[^>]+href="\.\/src\/assets\/branding\/textureforge-mark\.svg"/);
  assert.match(html, /class="brand-mark"[^>]+src="\.\/src\/assets\/branding\/textureforge-mark\.svg"/);
});
