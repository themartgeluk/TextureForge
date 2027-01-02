# Changelog

## 0.4.0 — Release preparation

### Added
- Added dedicated square mark and horizontal wordmark SVG assets. The header uses the horizontal asset on wider layouts and switches to the square mark on narrow screens; either asset can be replaced independently.

### Improved
- Unified the editor, texture workspace, toolbars, project tiles, dialogs and settings surfaces around a flat black and #55FF55 palette with crisp pixel-style borders.
- Clarified settings hierarchy by separating project-data actions into a distinct section and tightening dialog headings, spacing and action placement.
- Prepared package, native desktop and app metadata for version 0.4.0.

### Verification
- This entry records release preparation, not a published release. Windows installer and automated checks are pending the 0.4.0 pull request CI.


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
