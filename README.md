# TextureForge 0.4.0

A Minecraft resource-pack editor built with Tauri 2, Rust, vanilla HTML/CSS/JavaScript and Vite. The interface uses a flat black Minecraft-inspired palette, bright #55FF55 controls, crisp pixel borders and the bundled Monocraft typeface. Project data is stored locally.

### Interface typography
- The application UI uses the bundled [Monocraft](https://github.com/IdreesInc/Monocraft) font, a Minecraft-inspired typeface, with system sans-serif fallbacks for unsupported glyphs. The font is distributed under the SIL Open Font License 1.1; see `src/assets/fonts/OFL.txt` for the required copyright and license notice. Monocraft is an independent fan project and is not affiliated with Mojang or Microsoft.

## Screenshots

Screenshots in this section are intended to show the real application rather than mockups. The repository currently has no captured application screenshots committed, so no illustrative or generated images are presented as product captures.

The 0.4.0 screenshot set should cover:
- **Home:** empty workspace and populated project library.
- **Editor:** texture library, framed canvas, drawing toolbar and settings panel.
- **Dialogs:** Help, Settings and Minecraft connection.
- **Responsive layout:** narrow phone-width home and editor views.

Capture these from the built desktop application and a real narrow viewport before adding image links here. CI verifies builds and automated checks; it does not produce trustworthy UI screenshots.

## Features

### Projects
- Separate Java and Bedrock projects with independent texture edits.
- Search projects by name, edition, version or description.
- Sort by recently opened, recently updated, name or number of edited textures.
- Duplicate projects, track recent opens, and import/export portable project backups.
- Restore the local recovery copy if IndexedDB is empty or project data needs recovery.
- Batch-export all projects into one ZIP containing separately validated Java `.zip` and Bedrock `.mcpack` files.
- IndexedDB storage with the original localStorage project copy retained as a recovery fallback.

### Vanilla texture library
- Fetches the selected Java release's asset index from Mojang's version manifest.
- Java 1.21.11 is the default project version (resource-pack format 75).
- Browses PNG textures by blocks, items, entities, armor/equipment, environment, GUI, particles and miscellaneous categories.
- Lazy thumbnail loading, incremental result display, in-session per-version asset-index caching and retryable load errors.
- Missing or unavailable thumbnails have a visible placeholder; the library does not silently substitute a different texture.

### Pixel editor
- Brush, eraser, flood fill, line, rectangle, filled rectangle, ellipse outline, filled ellipse, rectangular marquee selection/move and eyedropper.
- Drag a selection to move its pixels; Delete clears the selected area and Escape removes the marquee. Selection moves are undoable and remain inside the texture bounds.
- Undo/redo, grid, flip, rotate and horizontal/vertical mirrored drawing.
- Exact colour replacement, transparent-edge outline and checker dither helper.
- Zoom controls and wheel zoom; hold Space and drag or use the middle mouse button to pan.
- Recent colour swatches and in-memory copy/paste between textures with matching dimensions.
- Replace a library texture with a PNG, restore the vanilla source, and generate a pack icon from the selected texture.

### Export and install
- Java resource-pack ZIP export with `pack.mcmeta`, texture paths and optional `pack.png`.
- Bedrock `.mcpack` export with manifest and the complete bundled vanilla terrain/item atlas definitions.
- PNG signature, chunk, CRC32, IHDR colour/depth/compression, dimensions, path, duplicate and metadata validation before export; rejects trailing data after IEND and unmapped Bedrock textures.
- Native direct installation is available in the Tauri desktop app when a supported Minecraft directory is detected.

## Install on Windows

1. Open the [TextureForge GitHub Releases](https://github.com/themartgeluk/TextureForge/releases) page.
2. Choose the **0.4.0** release and download **`TextureForge_0.4.0_x64-setup.exe`** from its Assets section once the release is published.
3. Run the installer and follow the Windows setup prompts, then launch TextureForge from the Start menu.

The CI workflow also publishes a temporary Actions artifact named **`TextureForge-0.4.0-Windows-Installer`**. It contains the Windows NSIS installer and is retained for 30 days; use the GitHub Release asset for the permanent, versioned download once published. The artifact is a ZIP download from Actions, not the installer executable itself.

## Desktop account integration
- Windows Minecraft installation detection.
- Microsoft device-code authentication through the native Tauri backend; no password is requested by TextureForge.
- OAuth/Xbox token data is held in native process memory and is not written to localStorage or project backups.
- The Microsoft sign-in flow has not been verified with a real account in this development pass.

## Run locally

Requires Node.js 22 or later and npm:

```bash
npm ci
npm run dev
```

Build the frontend:

```bash
npm run build
```

For the desktop app, install the Tauri 2 Windows prerequisites and run:

```bash
npm run tauri dev
```

Create a Windows NSIS installer:

```bash
npm run tauri build -- --bundles nsis
```

The repository's GitHub Actions workflow builds the Windows NSIS installer and uploads it as a 30-day workflow artifact.

### Performance profiling

Run `npm run profile` to compare repeated texture-search scans with a precomputed lowercase index at 10k, 50k and 100k synthetic texture paths. The report includes median and p95 timings, match parity, a speed ratio and heap usage. Set `TEXTUREFORGE_PROFILE_SIZES` and `TEXTUREFORGE_PROFILE_ROUNDS` to adjust the workload. This is a repeatable Node.js microbenchmark, not a substitute for profiling the live Tauri/WebView interface.

## Bedrock atlas source and compatibility

The bundled files `src/bedrock/terrain_texture.json` and `src/bedrock/item_texture.json` are derived from Mojang's public [bedrock-samples](https://github.com/Mojang/bedrock-samples) repository, pinned for this release to source commit `8f675ac1018d3c170a8cc1027421275c7867ad2b`.

Texture-to-atlas resolution uses the bundled atlas keys and paths plus a small set of explicit Java-to-Bedrock naming aliases. When an edited block or item texture has no verified atlas mapping, export stops with an explanatory error instead of inventing an atlas entry. Existing atlas variants are retained; only the matching path is replaced.

Mojang's upstream repository states: "By downloading the files in this repository, you agree to the Minecraft End User License Agreement and that these files are subject to its terms." See the [Minecraft EULA](https://www.minecraft.net/en-us/eula) and the [bedrock-samples LICENSE.md](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/LICENSE.md) before using or redistributing those sample definitions. Minecraft and Mojang are trademarks of Microsoft Corporation; TextureForge is an independent community project and is not affiliated with or endorsed by Mojang or Microsoft.

**Compatibility status:** Atlas definitions are bundled and the export structure is generated from them, but the resulting packs have not been opened in a real Bedrock installation. Full Bedrock runtime compatibility is not claimed.

## Interface and accessibility

- A short, dismissible quick-start guide and an in-app Help dialog explain the basic project, texture editing and export workflow.
- Project defaults can be set for Java/Bedrock edition, Minecraft version and export filename convention. Defaults apply to new projects; existing project settings are preserved.
- Keyboard focus indicators are visible, and non-essential UI motion is reduced when the operating system requests reduced motion.
- Editor layout adapts to tablet and narrow mobile widths, with scrollable tool controls on smaller screens; the desktop window can be resized down to 640 × 520.
- The editor supports zoom and pan, recent colour swatches, and copy/paste between textures with matching dimensions.
- Texture category membership is cached after loading the Mojang asset index, avoiding repeated path classification during search and incremental rendering.

## Known limitations and verification

- The vanilla library lists PNG assets from the selected Java asset index. Non-PNG assets such as animation metadata, shaders, models, sounds and fonts are not editable through the pixel-texture list.
- The texture index and thumbnails require an internet connection on first load. Asset indexes are cached in memory for the current app session; the binary textures are not downloaded in bulk.
- Some Minecraft textures do not have a one-to-one Bedrock atlas equivalent. Those exports are intentionally rejected until a verified mapping is added.
- Java 1.21.11 uses resource-pack format 75 and splits item textures into a separate items atlas; this application currently exports Java textures in their original resource paths rather than building or validating a full Java atlas model.
- Minecraft installation detection checks common Windows paths; custom launcher locations and alternate package identifiers may not be detected.
- Microsoft account authentication, Windows installation/launch, and Java/Bedrock in-game pack loading require personal device/account testing and remain unverified here.
- GitHub Actions can prove the Windows installer compiles and packages. It cannot prove the installer runs correctly on every Windows PC.

## Release

See [CHANGELOG.md](CHANGELOG.md) for the 0.4.0 changes and [the 0.4.0 release notes draft](docs/releases/0.4.0.md) for the GitHub Release copy. The npm, Tauri and Cargo package metadata are kept on the same version.
