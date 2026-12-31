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
- Music: beats made by scripts/music/make_beats.py from the recordings below, all CC0 on freesound.org (open `freesound.org/s/<id>`).
  - Melodies and voices: dark piano 574346 (deadrobotmusic), Jazzmaster loop 845263 (Billyguiro), guitar 826335 (harrisonlace), bells and synths 859529 (NotMeat2020), vocal pad 577828 (lunaowwwww), soul vocal 816250 (CVLTIV8R, sung by Kait Ryan), humming 685680 (xkeril).
  - Drums and effects: 501553 and 517297 (muffin3k), 437273 (derickgtwk), 582403 (sparkbaby), 338905 (ToxemicCarton), 239906 (deleted user), 349503 (cabled_mess), 46446 (user 394391), 731551 (Teyloh), 442847 (krucifix), 361491 (FartBiscuit1700), 221528 (unfa), 29671 (hello_flowers), and drum loops 859526 (NotMeat2020) and 705498 (harrisonlace), plus a few one-shots from the Sonic Pi sample set (CC0).
  - Shouts: 57204 (Jace), 345083 and 345087 (metrostock99), 340365 (deleted user), 475444 (bogenseeberg), 345458 (Artmasterrich), 166129 (deleted user), 333418 (jayfrosting), 188488 (unfa), 559097 (Audeption).
  - Producer sounds: Luger-style snare 347137 (NovaSoundTechnology), 808 cowbell 846656 and sub drop 873707 (CAT-FOX_ALEX), gunshot 369782 (morganpurkis), reload 396331 (nioczkus), alarm 663389 (adh.dreaming), cash register 878619 (Qvantor), rewind 721612 (LuKaiX), laugh 659228 (AquantiuM).
  - Synths: Vital and Surge XT. Both were used only to render; neither ships with the game.
- Garden roof planks and lawn (weathered_planks, leafy_grass): Poly Haven (polyhaven.com), CC0.
- Downtown facades, cars, street lamps, planters and street furniture: Poly Haven (polyhaven.com), CC0.
