# Backlund · Phelps Street crossroads

Editable Blender environment based on `reference/Backlund-Crossroads.png`. The original reference is unchanged. All deliverables are in this directory; there is no separate root-level `backlund/` directory.

## Deliverables

- `backlund.blend`: editable metre-scale source, six environment Collections, editable sign text, packed textures and fonts, existing Audrey in a separate reference Collection, six saved cameras and preview lights.
- `backlund-street.glb`: complete static environment. Six material-batched groups, 379,722 triangles, 26 materials, 17 embedded images, 61,850,244 bytes (58.99 MiB). No external buffer/image dependencies, animations, skeletons, cameras or lights.
- `previews/01-overview.png`: full top-down street overview.
- `previews/02-south-alley.png`: entering from the south alley.
- `previews/03-shop-turn.png`: passing the chamfered shop, with its projecting tea sign.
- `previews/04-foundation-towers.png`: after the turn, looking toward No.22 and the twin-tower skyline under darker preview lighting.
- `previews/05-reverse-alley.png`: camera in front of Audrey, looking back down the built-out south alley.
- `previews/06-number-22.png`: door-number legibility from across the street under darker lighting.
- `ASSET_SOURCES.md`: actual external assets, links, published licence information, modifications and existing-project provenance.
- `scripts/` and `validation/`: construction/export/reimport scripts, browser preview and measured evidence.

## Scene and route

Blender coordinates are **X east / Y north / Z up**. glTF/Three.js coordinates are **X east / Y up / Z south**, mapping `(x,y,z) → (x,z,-y)`. One unit is one metre. The origin is the crossroads centre; road surface is at Z=0, pavement at Z=0.16 m. Kerbs sit outside the clear carriageways, with rounded intersection corners.

Main carriageway: 6.5 m; main walking strip: 1.6 m each side. North/south carriageway: 4.5 m; walking strip: 1.2 m each side. The pavement mesh continues beneath buildings and forecourts; the contrasting back-edge strip marks the specified walking width.

The route follows the west pavement of the south alley, passes the chamfered corner shop, then turns west along the south side of Phelps Street. The foundation entrance is on the north side. Its door is recessed 0.65 m, approached by three low steps; the separate `22` is intentionally larger than household numbers. The tea-shop sign projects perpendicular to the chamfered wall and has a cup graphic and lettering on both faces. The cathedral is northwest behind the roof line, uniformly scaled from the source model, with symmetrical west towers.

There are **26 repeated three-house terrace modules**. Following the user's density correction, the east/west main street received **8 additional modules / 24 households**, on both sides toward both ends. North/south arms extend behind all acceptance cameras. Exactly five gas-lamp models are placed at the positions recorded in `validation/layout.json`; the hero corner lamp is at Blender `(-5.2,-3.94,0.16)`.

Collections `01_…06_…` contain the static environment. `90_Audrey_Scale_Reference` contains the supplied character/umbrella/rig and is excluded from the street GLB; `91_Preview_Rig` contains cameras and lighting. The importer's `glTF_not_exported` helper Collection remains hidden. Audrey's supplied scale is retained; visible evaluated body height is approximately 1.595 m. The original character files are unchanged.

Signs remain FONT objects in the source. Export converts only temporary copies to meshes. Wet street PBR shading and emissive mantles/windows survive export; actual light sources, fog and rain belong to the runtime. No unverified Loen glyphs were invented.

## Open the Three.js preview

Use the existing project service (no dependency changes):

```sh
cd character-miniprogram
npm run model:serve
```

Open [Backlund preview](http://127.0.0.1:8766/backlund). The existing Audrey review remains at `/review`. The preview loads the actual final GLB with the project's installed **Three.js r172 GLTFLoader**, and uses the existing Audrey GLB separately. Buttons select the six acceptance cameras; drag to orbit, scroll to approach, and toggle runtime rain/fog. Preview lighting is illustrative and is not embedded in the static model. The service remains limited to explicitly listed review assets and installed Three.js modules.

This adds a browser review route to the existing service; the mini-program's production character page has not been replaced by a street scene.

## Reproduce

Build and export were run on the connected Ubuntu server with **Blender 4.5.16 LTS**. Substitute the actual Blender executable below. DejaVu Serif/Serif Bold must be installed for reconstruction; the delivered `.blend` already packs them. Inputs are retained under `sources/` and `textures/`; Audrey falls back to the adjacent existing project asset if `sources/audrey-scale.glb` is absent.

```sh
wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/Backlund/scripts/build_backlund.py -- art-source/Backlund

wechat-blender -b art-source/Backlund/backlund.blend --python-exit-code 1 \
  --python art-source/Backlund/scripts/render_backlund.py -- art-source/Backlund

wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/Backlund/scripts/validate_backlund.py -- art-source/Backlund

wechat-blender -b art-source/Backlund/backlund.blend --python-exit-code 1 \
  --python art-source/Backlund/scripts/validate_source.py -- art-source/Backlund
```

`export_backlund.py` can also export directly from the saved source. It triangulates temporary meshes and writes tangents. `repair_tangents.py` supplies normal-orthogonal unit tangents at 16 UV-degenerate stone corners; it changes no positions, indices, normals, UVs, materials or scene transforms. This is included in the reproducible export pipeline.

For Khronos validation, install `gltf-validator@2.0.0-dev.3.10` in a temporary directory and run `scripts/validate_glb.mjs FILE`, setting `GLTF_VALIDATOR_MODULE` to that module's absolute directory. No project packages or lockfiles were changed.

## Verification and limits

- Final glTF Validator: **0 errors / 0 warnings**. Informational messages concern unused UV/tangent data and non-power-of-two images. All 17 image payloads are embedded, with no external buffers.
- Blender fresh reimport: six groups, all vertices finite; clear carriageways measured **6.4999998 m / 4.4999998 m**. Eight road/pavement surface probes passed. No.22 and both tower sightlines after the turn are unoccluded. The street-turn frame intentionally reveals the destination progressively; No.22 need not be visible before leaving the shop corner.
- Source inspection: 31 packed file images, two packed fonts, five lamp objects, 87 editable text objects. No.22, both towers and both tower tips project inside the final post-turn camera; address lettering is approximately 38 pixels high in the 1440×900 framing.
- Actual Three.js browser load, final hash agreement, route switching and console results are recorded in `validation/three-validation.json`.
- Existing mini-program `npm run build` passed with its existing vendor-size warning; dependencies remain r172 / adapter 2.0.4 / polyfill 1.1.4 / weapp-vite 2.1.4.
- Phone rendering, memory, download latency, framerate, temperature, collision/navigation and final mini-program street integration remain unverified. This complete environment has not yet been optimised into streaming chunks/LODs for phone delivery. This session did not upload or publish the mini-program or push the repository.

Final street GLB SHA-256:
`4327384ec2b6cd4b5dcfa50b2abb9e4c934519a905321b42fcdda68c261e9632`

## Modular Saint Samuel Cathedral (2026-11-22)

Saint Samuel Cathedral has been extracted into its own modular asset (`saint-samuel-cathedral.blend` / `saint-samuel-cathedral.glb`) placed at the northern end of the crossroads (`Blender (0.0, 42.0, 0.16)` = `glTF (0.0, 0.16, -42.0)`), facing south down Phelps Street toward the intersection. The legacy northwest placeholder (`05_Saint_Samuel`) was removed from `backlund-street.glb`, and the northern street arm was adapted to join the stone plaza and steps.

### Cathedral Scripts & Contracts

- `scripts/build_saint_samuel.py` (1,489 lines): builds the modular cathedral `.blend` and exports `saint-samuel-cathedral.glb` (plus updates/builds the relocated street layout in `build_backlund.py` / `export_backlund.py`).
- `scripts/validate_and_render_cathedral.py` (430 lines): re-imports `saint-samuel-cathedral.glb` in Blender, checks door hinge drift (`0.0 m`), closed center gap (`0.0762 m`), open clear gap (`3.5034 m`), `Door_Open` / `Door_Close` animation curves (`0 <-> ±95°`), raycast-open verification of all seven front-wall apertures (`StarLight_01`..`StarLight_07` / `StarLight_Mat_01`..`StarLight_Mat_07`), and Cycles GPU renders (`previews/01-overview.png`, `07-cathedral-street-approach.png`, `08-cathedral-exterior-plaza.png`, `09-cathedral-doors-open.png`, `10-cathedral-interior-nave.png`, `11-cathedral-altar-emblem.png`).

### Verified Modular Outputs (2026-11-22)

- `saint-samuel-cathedral.glb`: `6,536,088` bytes (`6.233 MiB`), MD5 `849711a9ba0b2522f337bb121f870dda`, SHA-256 `e8b2a8647d644a2e9ef1118d77a228db888938e391599e845e0fa1a078288c69`, Khronos `gltf-validator@2.0.0-dev.3.10` **0 errors / 0 warnings** (`200` infos, `85,908` reimported triangles, `180` meshes, `21` materials, `2` embedded JPEG textures, animations `["Door_Open", "Door_Close"]`, `extensionsUsed: []`).
- `backlund-street.glb` (north-arm updated): `44,793,504` bytes, MD5 `2efb8dbeb9e2667a43131bfe47becbf1`, SHA-256 `9b94e16bbd18587a1a00ffeba088dc2ac20dcc5ded3ce149640cfd6eb402af93`, Khronos validator **0 errors / 0 warnings** (`88` infos, `274,928` triangles, `5` meshGroups, `16` tangents repaired).
