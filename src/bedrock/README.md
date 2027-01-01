# Bundled Bedrock atlas definitions

Source: Mojang's bedrock-samples repository: https://github.com/Mojang/bedrock-samples

Pinned upstream commit: 8f675ac1018d3c170a8cc1027421275c7867ad2b.

Files:
- terrain_texture.json: 1,386 atlas keys.
- item_texture.json: 509 atlas keys.

The upstream LICENSE.md says that downloading repository files is subject to the Minecraft End User License Agreement: https://www.minecraft.net/en-us/eula. These JSON files are bundled as source data for mapping and preserving the vanilla atlas structure. Review the upstream terms before redistributing them.

The atlas definitions contain some references that do not correspond to a static PNG in the sample tree (for example TGA-based texture sets and engine-generated entries). Do not interpret the JSON reference count as a count of standalone PNG files.
