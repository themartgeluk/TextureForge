import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("0.4.0 release notes are ready for a GitHub Release without overstating verification", () => {
  const notes = read("../docs/releases/0.4.0.md");
  assert.match(notes, /^# TextureForge 0\.4\.0/m);
  assert.match(notes, /TextureForge_0\.4\.0_x64-setup\.exe/);
  assert.match(notes, /Microsoft account sign-in/);
  assert.match(notes, /still need verification on a real user device/);
});

test("Windows install steps point to the permanent release asset and explain the temporary CI artifact", () => {
  const readme = read("../README.md");
  assert.match(readme, /^## Install on Windows$/m);
  assert.match(readme, /TextureForge_0\.4\.0_x64-setup\.exe/);
  assert.match(readme, /TextureForge-0\.4\.0-Windows-Installer/);
  assert.match(readme, /retained for 30 days/);
  assert.match(readme, /GitHub Releases/);
});

test("Windows workflow publishes a versioned installer artifact and runs for release documentation changes", () => {
  const workflow = read("../.github/workflows/build-windows.yml");
  assert.match(workflow, /name: TextureForge-0\.4\.0-Windows-Installer/);
  assert.match(workflow, /path: src-tauri\/target\/release\/bundle\/nsis\/\*\.exe/);
  assert.match(workflow, /"CHANGELOG\.md"/);
  assert.match(workflow, /"docs\/releases\/\*\*"/);
});

test("0.4.0 changelog links release documentation and accurately states runtime limitations", () => {
  const changelog = read("../CHANGELOG.md");
  assert.match(changelog, /^## 0\.4\.0/m);
  assert.match(changelog, /0\.4\.0 GitHub Release notes draft/);
  assert.match(changelog, /TextureForge-0\.4\.0-Windows-Installer/);
  assert.match(changelog, /still require real-device verification/);
});
