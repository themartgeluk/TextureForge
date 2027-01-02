# Changelog

## 0.4.0 — Minecraft workspace and release polish

### Added
- Added a square TF application mark used consistently in the app header, browser favicon and native app icon.
- Added explicit empty, single-project and multi-project home states, including a focused single-project layout.
- Added grouped Help sections for the main workflow, keyboard shortcuts and export notes.
- Added grouped Settings sections for project defaults, project data and workspace behaviour.
- Added a clearer Minecraft integration panel for installed editions, account status and connection details.
- Added a README screenshots section with a real-capture checklist; no mock screenshots are presented as application captures.
- Added Windows installation instructions and a dedicated 0.4.0 GitHub Release notes draft.

### Improved
- Refined the home, project cards, editor, toolbar, canvas frame, inventory-like texture slots, dialogs and Minecraft panel.
- Standardised the interface on black surfaces, #55FF55 accents, Monocraft typography and crisp pixel-style borders.
- Improved dialog, settings and Minecraft panel usability at tablet and narrow phone widths.
- Standardised the CI installer artifact name as `TextureForge-0.4.0-Windows-Installer`.
- Kept the npm, lockfile, Tauri and Cargo version metadata aligned at 0.4.0.

### Verification
- Automated regression tests cover project states, editor hierarchy, dialog structure, responsive rules, branding and version consistency.
- Windows installer build and upload are validated by the 0.4.0 pull request workflow.
- Microsoft account sign-in, installation on a personal Windows PC and in-game Java/Bedrock pack loading still require real-device verification.

## 0.3.0 — Round 3 development

### Added
- Project search by name, edition, version and description.
- Project sorting by recently opened, recently updated, name and edited texture count.
- Last-opened and last-edited project timestamps.
- In-memory Java asset-index caching per version, lazy thumbnails, stale-request protection and retryable library errors.
- Explicit missing-thumbnail placeholders and corrected Java block/item category recognition.
- Editor zoom, wheel zoom, Space-drag/middle-button panning, recent colour swatches and dimension-safe texture copy/paste.
- Bundled Mojang Bedrock terrain and item atlas definitions (1,386 terrain keys and 509 item keys).
- Bedrock atlas resolution based on actual bundled atlas keys and paths; unsupported mappings now fail with a clear error.
- Validation of Mojang atlas JSON structure through a repeatable repository check.

### Improved
- Bedrock export retains the full vanilla atlas definitions and updates only the matching texture reference, preserving array variants and entry metadata.
- Bedrock atlas resolution chooses the matching texture variant inside multi-texture arrays.
- Project timestamps now change when textures are edited, replaced or reset.
- Windows CI now validates pull requests and committed lockfiles, including atlas JSON changes.

### Fixed
- Corrected Bedrock non-atlas output paths to avoid duplicate PNG extensions.
- Corrected Bedrock validation to resolve atlas metadata before checking collisions.
- Repaired texture-library thumbnail markup and graceful load-error placeholders.
- Added safe missing-asset and network-error states.

### Verification
- GitHub Actions Windows NSIS build for the prior main commit completed successfully, including installer artifact upload.
- The Round 3 pull request is separately built and checked by CI.
- No real Microsoft account, local Windows installation, Java runtime or Bedrock runtime tests are claimed.

## 0.2.0
Initial Tauri desktop resource-pack studio with Java/Bedrock projects, Mojang asset-index browsing, pixel editing, ZIP/MCpack export, backups, Windows installation detection and native Microsoft device-code authentication implementation.
