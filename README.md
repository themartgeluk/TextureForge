# TextureForge

A Minecraft-inspired resource-pack studio with a Tauri 2 Windows desktop app.

## Current features
- Multiple independent Java and Bedrock resource-pack projects
- Live Minecraft release-version discovery and Mojang asset-index texture library
- Pixel editor with brush, eraser, fill, line, rectangle, eyedropper, undo/redo and transforms
- Java resource-pack ZIP export and initial Bedrock .mcpack export
- Project backup and restore
- Windows desktop detection for Java and Bedrock installation folders
- Direct resource-pack installation into the detected Java or Bedrock resource-pack directory
- Native Microsoft device-code sign-in with Xbox authentication and gamertag lookup; tokens are kept in desktop-process memory only

## Run the web workspace
```bash
npm install
npm run dev
```

## Run the desktop app
Install the Tauri 2 prerequisites for Windows, then:
```bash
npm run tauri dev
```

## Microsoft sign-in setup
TextureForge is configured with a public-client app registration for personal Microsoft accounts and uses Microsoft's device-code flow. The sign-in code is shown in the Minecraft panel; complete sign-in at Microsoft's verification page, then press “I've signed in”. OAuth, Xbox Live, and XSTS requests run in the native Tauri backend to avoid browser CORS restrictions. Tokens are held in memory only and are not written to localStorage or project backups. The Xbox gamertag can be retrieved even if the optional Minecraft Services profile exchange is unavailable. The live sign-in flow still needs a real account test.

## Current limitations
- Java/Bedrock detection checks common Windows installation locations; custom launcher paths and alternate package IDs may not be detected.
- Bedrock export is an initial compatibility layer and has not been validated against every Bedrock texture schema.
- Microsoft sign-in requires a real app client ID and Xbox/Minecraft account setup.
- Desktop installation has not yet been verified on a real Windows Minecraft installation.
