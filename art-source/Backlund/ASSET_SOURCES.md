# Backlund · asset sources

The layout reference is the project's `reference/Backlund-Crossroads.png`. Road dimensions and the three-stage route follow the brief. This is an adaptation for the project, not a claim that the illustrated road network is a canonical map.

## External assets actually used

| Asset | Source and download | Published licence | Changes in this scene |
| --- | --- | --- | --- |
| Victorian terrace houses | [1DesignTool / StoicSoft](https://1designtool.com/3d/models/victorian-street-terrace-houses), [original GLB](https://assets.stoicsoft.com/1designtool/3d/models/victorian-street-terrace-houses/883cb41fb3/model.glb) | [1DesignTool library licence](https://1designtool.com/3d/license): personal/commercial project use and modification; no standalone asset/model-pack resale or redistribution. The page identifies this as an AI-authored model. | Reused brick bodies, slate roofs, chimneys, sash/bay windows, doors, steps, railings and rear extensions as one 15.37 m module. Remapped palette materials to the scene's restrained brick/stone/iron palette, added UVs and brick textures, house numbers and lit panes. Rotated/repeated down all street arms and into the south alley. |
| Generic gothic cathedral | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/generic-gothic-cathedral-89717f0f), [GLB](https://files.innerscene.com/library/generic-gothic-cathedral-89717f0f/ed8fd2af87dba8c0134f/generic-gothic-cathedral.glb) | Page states CC0 1.0; original Innerscene model. | Uniform scale 0.42; relocated northwest behind the street roofs; limestone darkened, roof and metal palette unified. Removed central crossing spire and crosses to make the symmetric west towers the main silhouette. This is an adapted Saint Samuel environment prop, not a surveyed reconstruction. |
| Cast-iron street lamp / `street_lamp_01` | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/cast-iron-street-lamp-53b9650f), [Poly Haven original](https://polyhaven.com/a/street_lamp_01), [GLB](https://files.innerscene.com/library/cast-iron-street-lamp-53b9650f/11b501fdb5a5ea923dfe/polyhaven-street-lamp-01.glb) | CC0, Josh Dean / Poly Haven, as credited by the source. | Preserved 3.87 m height; decimated the mesh to 16% of original faces; shared the result across exactly five positions. Replaced glass/bulb shading and added visible warm emissive mantles. Preview point lights are separate from the static export. |
| Bricks001 | [ambientCG](https://ambientcg.com/view?id=Bricks001), [1K JPG download](https://ambientcg.com/get?file=Bricks001_1K-JPG.zip) | [CC0](https://docs.ambientcg.com/license/), Lennart Demes / ambientCG. | Used base colour, OpenGL normal and roughness maps for terrace brickwork, foundation and shop. UV scale approximately 2.05 m per tile for reused masonry. |
| PavingStones001 | [ambientCG](https://ambientcg.com/view?id=PavingStones001), [1K JPG download](https://ambientcg.com/get?file=PavingStones001_1K-JPG.zip) | [CC0](https://docs.ambientcg.com/license/), Lennart Demes / ambientCG. | Used colour/normal/roughness maps for the wet carriageways and pavement, with different roughness multipliers. The low pavement is geometric; surface relief is a normal map. |
| DejaVu Serif / Serif Bold | [DejaVu Fonts](https://dejavu-fonts.github.io/), installed Ubuntu font files | DejaVu/Bitstream font terms; see `sources/DejaVu-LICENSE.txt`. | Packed into the editable Blender scene; used for signs and address plaques. Text is converted only in the temporary GLB export copies. |

The `.blend` contains editable source components and the final street is a combined project scene. Retained downloads are working inputs for this project; they are not being published as a standalone third-party asset pack. Source-page licence descriptions above are recorded as supplied by the publishers, without additional rights verification.

## Existing project assets

- Audrey: `../audrey-walk-variants/audrey-walk-variants.glb`. The complete supplied character, umbrella, materials and rig are reused in the Blender reference Collection and browser preview. Provenance remains in [the umbrella source record](../audrey-umbrella/SOURCES.md) and [the character README](../adurey-hall/README.md). No character geometry is included in `backlund-street.glb`.
- Reference plan: `reference/Backlund-Crossroads.png`, already present in this project. Retained unchanged.

## Newly authored project geometry and signage

Carriageways, rounded kerbs, pavement, the foundation shell/entrance/steps, shop's chamfer shell and storefront, double-sided tea sign and bracket, separate 22 plaque, street signs, grates, barrels and far street closures were authored for this scene. The foundation and shop share the reused masonry material and the same frame proportions/palette as the terrace modules.

The institution and street text are exactly the user-specified `LOEN CHARITY BURSARY FOUNDATION` and `PHELPS STREET`. The door-side `22` is a separate high-contrast plaque. English names are not retranslated. Secondary tea-shop text is fictional dressing. No unverified Loen glyphs are used.

## Download and inventory evidence

Original downloads are under `sources/`; selected material maps are under `textures/`. `validation/source-assets.json` records dimensions and named components measured by Blender after actual import. `validation/downloads.json` records URLs, local byte counts and SHA-256 values. Network page requests through Python returned HTTP 403 for some hosts; direct asset downloads with curl succeeded. Models were inspected after download rather than accepted on their listing descriptions alone.

## Saint Samuel Cathedral Rebuild & Reference Archive (2026-11-22)

### Modular 3D Source & Procedural Modeling

| Asset / Contribution | Source and Download | Published Licence | Changes in This Scene |
| --- | --- | --- | --- |
| Vampire Crypt and Gothic Cathedral pack (modular kitbashing reference) | [3DAssets.dev](https://3dassets.dev/packs/vampire-crypt-and-gothic-cathedral), API manifest & GLBs under `reference/models/3dassets-gothic-cathedral/` | CC0 1.0, as stated by source pack | Downloaded modular GLBs as structural reference / selective kitbashing input; superseded the old Innerscene northwest placeholder. |
| Saint Samuel Cathedral modular exterior & interior (`saint-samuel-cathedral.blend` / `.glb`) | Authored in Blender via `scripts/build_saint_samuel.py` | Project original + CC0 materials (`Bricks001`, `PavingStones001`, `ambientCG` / procedural stone) | Standalone GLB (`6,536,088` bytes) positioned at crossroads north axis (`Blender (0.0, 42.0, 0.16)` / `glTF (0.0, 0.16, -42.0)`): pure-black ashlar body, twin bell towers, plaza & steps, `Door_Left`/`Door_Right` (`Door_Open`/`Door_Close`), walkable prayer hall, benches, confessionals, altar, 3D Evernight Dark Sacred Emblem (all Christian crosses/statues excluded), and 7 front-wall starlight apertures (`StarLight_01`..`StarLight_07`). |

### Research Archive (`reference/`)

Collected into `reference/` (manifest in `reference/fetch-log.json`) with strict separation between canon text, licensed visuals, competition fan art, and generic architectural references:

- **Canon novel excerpts (`reference/lore/`)**: `fandom-evernight-church.txt`, `wikigg-evernight-church.txt`, `sobqg-saint-samuel-prayer-hall.txt`, `taptap-saint-samuel-caption.txt`. Seven front-wall apertures (`StarLight_01`..`StarLight_07`) were chosen as an explicit architectural proportion rule where canon text did not fix an exact count for Saint Samuel Cathedral (without conflating Tingen's Saint Selena Cathedral).
- **Official / licensed media (`reference/official/`, `reference/donghua/`)**: `taptap-saint-samuel-01..03.jpg`, `artbook-poster-01..08.jpg`, `evernight-church-wiki.jpg`, `evernight-goddess-emblem.jpg`, `evernight-sacred-emblem-hd.png`, `donghua-saint-selena-cathedral.jpg`.
- **Official competition fan art (`reference/ggac/`)**: `huamu-saint-samuel-cathedral.jpg` (treated as visual inspiration only, not canon).
- **Candidate 3D search records (`reference/models/`)**: `polyhaven-candidates.json`, `sketchfab-metadata.json`, `3dassets-gothic-cathedral/`.
