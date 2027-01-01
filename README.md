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
- Microsoft device-code sign-in scaffold with Xbox authentication and gamertag lookup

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
Register a public-client app in Microsoft Entra and configure it for personal Microsoft accounts. Add the app's client ID in TextureForge's Minecraft panel. The app uses Microsoft's device-code flow and Xbox authentication; it never asks for a Microsoft password. Account authentication and gamertag lookup require the app registration to be configured and are not yet verified against a production app registration.

## Current limitations
- Java/Bedrock detection checks common Windows installation locations; custom launcher paths and alternate package IDs may not be detected.
- Bedrock export is an initial compatibility layer and has not been validated against every Bedrock texture schema.
- Microsoft sign-in requires a real app client ID and Xbox/Minecraft account setup.
- Desktop installation has not yet been verified on a real Windows Minecraft installation.
