# TextureForge

A Minecraft-inspired resource-pack studio moving toward a native desktop app.

## Current foundation
- Multiple independent resource-pack projects
- Per-project edition and Minecraft version settings
- Project duplication and deletion
- Live release-version discovery from Mojang's version manifest
- Texture-path discovery from the selected version's official asset index
- Minecraft-inspired dark workspace
- Tauri 2 desktop application scaffold

## Run the web workspace
```bash
npm install
npm run dev
```

## Run the desktop app
Install the Tauri 2 prerequisites for your operating system, then:
```bash
npm run tauri dev
```

## Next milestones
1. Download actual texture PNGs from the asset index and show real thumbnails.
2. Build the pixel editor and per-texture project storage.
3. Generate valid Java resource-pack ZIPs (pack.mcmeta + assets/minecraft/...).
4. Add native Minecraft detection, install and launch integration.
5. Add Bedrock manifest and .mcpack export.

The current Export project action saves an editable project backup, not a finished Minecraft resource pack yet.