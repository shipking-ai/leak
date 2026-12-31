# Asset credits

All third-party models, textures and animation clips shipped by LEAK are self-hosted under
`public/assets/` and released under **CC0 1.0 Universal (public domain)**. License texts are in
`public/assets/licenses/`.

| Asset | Source pack | Author | License | Changes made for LEAK |
| --- | --- | --- | --- | --- |
| `public/assets/chars/rook.glb` | **Modular Character Outfits – Fantasy** (Standard free version): `Female_Ranger` (`MI_Ranger` outfit, BaseColor / Normal / ORM) + **Universal Base Characters** (Standard): `Superhero_Female` head, eyes, brows and hair | Quaternius | CC0 1.0 | Outfit and base body merged onto one 65-joint skeleton, base body cropped to the head/eyes/brows, outfit textures recolored to a dark violet shadow palette, textures re-encoded as WebP |
| `public/assets/chars/cable.glb` | Same two packs: `Male_Ranger` outfit + `Superhero_Male` head, eyes, brows, beard and hair | Quaternius | CC0 1.0 | Same merge/crop; outfit textures recolored to black / orange hi-vis with steel accents, WebP |
| `public/assets/chars/blastforge.glb` | Same two packs: `Male_Ranger` outfit + `Superhero_Male` head, eyes, brows and hair | Quaternius | CC0 1.0 | Same merge/crop; outfit textures recolored to blackened iron and leather with bronze-orange accents, WebP |
| `public/assets/chars/bloodking.glb` | Body and hands: **Universal Base Characters** (Standard). Armour, helm, horns, crown and cape are original, modelled in `scripts/blender/fighters_build.py` from the project owner's own character art | Quaternius (body) | CC0 1.0 (body) | Sculpted, baked and compressed |
| `public/assets/anim/clips.glb` | **Universal Animation Library** and **Universal Animation Library 2** (Standard) | Quaternius | CC0 1.0 | 17 named clips retargeted/trimmed onto the same skeleton (`idle`, `idle_ready`, `walk`, `jog`, `run`, `dash`, `block`, `light1`, `light2`, `light3`, `heavy`, `hit`, `knockback`, `ko`, `getup`, `awaken`, `awaken_idle`) |

The fighter identity gear (hard hat, goggles, storm pack, cable coil, hooded mask, scarf, horned
furnace helm, flame crown, pauldrons, furnace core, gauntlets, tassets, greaves) is original
three.js geometry built in `src/game/gear.ts`; no third-party code or art is used for it.

All arena props, buildings, skyline, lighting, rain, the night sky dome, the wet-ground reflector
shader and every procedural PBR texture set (concrete, brick, stone, tile, metal, dark metal, wood,
paint, rubber, glass, leaf, roof, window facades) are original work generated in code at runtime
(`src/engine/renderer3d.ts`, `src/game/plaza.ts`); no third-party art or textures were added in
Round 12 and the licence list is unchanged.

Source pages:
- https://quaternius.com/packs/universalbasecharacters.html
- https://quaternius.com/packs/modularcharacteroutfitsfantasy.html
- https://quaternius.com/packs/universalanimationlibrary.html
- https://quaternius.com/packs/universalanimationlibrary2.html

Build scripts: `scripts/assets/build_fighters.mjs` (fighter GLBs) and `scripts/assets/build_assets.mjs`
(`clips.glb`). Original source archives are not committed because of size.

License files:
- `public/assets/licenses/Quaternius-Universal-Base-Characters-CC0.txt`
- `public/assets/licenses/Quaternius-Modular-Character-Outfits-CC0.txt`
- `public/assets/licenses/Quaternius-Universal-Animation-Library-CC0.txt`
- `public/assets/licenses/Quaternius-Universal-Animation-Library-2-CC0.txt`

## Battlegrounds roof, stages and interface

- Rooftop props, surfaces and the sky and stage panoramas: Poly Haven (polyhaven.com), CC0.
- Fighter animation clips: Mesh2Motion asset library, CC0.
- Barlow Condensed typeface by Jeremy Tribby: SIL Open Font License 1.1 (via @fontsource/barlow-condensed).
- Music: original, written and mixed by scripts/music/make_beats.py. No loops or sampled songs. Synths are Surge XT (GPL-3.0 software, used only to render; not shipped) with its bundled presets. Drum one-shots come from the Sonic Pi sample set (CC0, https://github.com/sonic-pi-net/sonic-pi/tree/dev/etc/samples). Congas, cowbell, shaker, toms and the upright piano come from the Versilian Community Sample Library (CC0, https://github.com/sgossner/VCSL).
- Garden roof planks and lawn (weathered_planks, leafy_grass): Poly Haven (polyhaven.com), CC0.
- Downtown facades, cars, street lamps, planters and street furniture: Poly Haven (polyhaven.com), CC0.
