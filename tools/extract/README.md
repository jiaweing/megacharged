# Game data extract and import

Reads a released mo.co APK and fills the `mocodb` MongoDB database that the
server's game API reads. Run both commands again for every game update.

## Commands

Run from the repo root.

```sh
bun tools/extract/run.ts --apk <apk, apkm, xapk or folder of split apks> --out <folder>
bun tools/extract/art.ts --apk <same apk> --data <folder written by run.ts> --astcenc <path to astcenc>
bun tools/extract/import.ts --data <folder written by run.ts> --version <game version> --art-dir <ART_DIR> [--released YYYY-MM-DD]
```

- `run.ts` only unzips and parses. It checks the APK signature, then writes the
  data tables, texts, worlds, maps and a `manifest.json` to the output folder.
- `import.ts` builds the records, decides `released` for each one, and replaces
  the records of that game version. Older versions stay for the patch diff and
  the version history (see below). `--released` stores the day the version
  reached the store; without it a re-import keeps the day stored before.
- `art.ts` draws the game art into `<data>/art`: every icon, cover and map
  glyph the tables point at, cut from the `.sc` sprite sheets and saved as
  WebP in web sizes, plus one top-down map base per map, drawn from its tile
  grid. Files are named by content hash. `art/manifest.json` lists them, with
  the tool versions and every sprite that could not be drawn.
- `import.ts` links the art to the records by the game's keys and copies the
  files of released records only into `--art-dir` (or `ART_DIR`), the folder
  the server serves. Without `<data>/art` the import runs without art.
- The import writes to `DATABASE_URL`, or to the local database on port 27019
  when it is not set (`packages/db/src/local.ts`).

### Art tools

- astcenc 5.7.1 from github.com/ARM-software/astc-encoder releases (Apache
  2.0); use `astcenc-sse4.1` (or `-avx2`) from the zip for your platform. It
  decodes the ASTC atlases and is run as a separate program; the APK's files
  are never run.
- sharp (libvips, libwebp) resizes and writes WebP; it is a dependency of this
  package.

### 3D models

```sh
bun tools/extract/models.ts --apk <same apk> --data <folder written by run.ts> --astcenc <path to astcenc> --decoder <converter checkout> --python <python with its packages>
```

- `models.ts` converts the 3D model of every boss and monster prefab
  (`CharacterType` Boss, Normal and Strong) into one small GLB per prefab in
  `<data>/art/files`, named by content hash, and lists them in
  `art/models.json` by prefab, with the characters that use each one, the
  sizes, and every character whose model could not be found or converted.
  `--only <names>` limits the run to some characters, for tests.
- The rig is found by the game's file naming (`src/models/resolve.ts`), the
  idle clip next to it is copied onto the rig, and the prefab's texture graph
  supplies its tinted colours. Textures are written as WebP at 512 px and the
  meshes are compressed with meshopt (`EXT_meshopt_compression`), so the site
  needs the meshopt decoder and nothing else.
- The game's GLB files use Supercell's own layout (a FlatBuffer chunk, packed
  vertices and animations). They are read by Supercell-Flat-Converter
  (github.com/Daniil-SV/Supercell-Flat-Converter, commit a0ac5f47b8e2088c088b0043f49508611f7bc660), run as a
  separate Python program through `src/models/decode_sc_gltf.py`. It is not
  part of this repo and has no license file, so it is a local tool like
  astcenc: clone it, check out that commit, and give it a Python with
  `binary-reader`, `flatbuffers` and `numpy<2`.
- `import.ts` refuses to run when `art/manifest.json` is there but `art/models.json` is not,
  because linking without it would drop every model and the art prune would
  delete the GLB files; pass `--without-models` to import with no 3D models.
  With `art/models.json` it adds the model to the
  art of each released boss and monster, and copies its GLB into `ART_DIR`.
  The server serves it at `/api/art/model/<kind>/<slug>.glb`.
- Before it stores anything, `import.ts` prints how many pictures and how many
  models the prune would remove from `ART_DIR` ("pictures to remove: N of M,
  models to remove: N of M"). Each kind is checked on its own: the import
  refuses to run when it would remove more than 5 files and more than a tenth
  of either kind, since an empty or half-failed `art/manifest.json` or
  `art/models.json` would otherwise delete art that live pages use. Pass
  `--allow-large-prune` when a large removal is meant.

For 14.4.0 the step writes 249 models, 43.8 MB in all (about 176 kB each,
814 kB at most). 20 characters have no rig in the APK under any name the
naming rule finds; `models.json` lists them under `unresolved`.

The art is not in git. For 14.4.0 the art step writes 39 MB (2071 files), and
the import copies the 17 MB (639 files) of released records into `ART_DIR`, a
folder on the server's data volume that is filled on each game update.

Keep the APK and the output folder outside the repo. No game file belongs in
git; the tests use small fixtures written by hand.

## Release gate

A record is shown only when `released` is true. The import sets it from the
game data's own flags (not disabled, no debug or test marker). Where the data
cannot tell, an entry in `packages/game-data/release-allowlist.json` can release
a record, and every entry must link a public official source. When unsure, a
record stays hidden.

The gate itself is in `packages/db/src/game-queries.ts`: every query filters on
`released` and strips references to hidden records, so nothing unreleased
leaves the API.

## Version history

Versions are ordered by number, part by part (`1.10.0` is newer than `1.9.0`),
never by the time they were imported, so versions can be imported in any
order, older after newer included, and give the same database.

- First and last seen of every record are recomputed over all versions.
- `game_changes` holds one document per released record that was added,
  changed or removed in a version against the version just below it:
  `gameVersion`, `previousVersion`, `kind`, `key`, `name`, `slug`, `variant`,
  `type` and, for a changed record, `fields` (`path`, `before`, `after`; at
  most 200, the rest counted in `moreFields`). After a version is stored, the
  import recomputes the documents of that version and of the next higher one.
- Only what the API shows counts: released records, with references to hidden
  records stripped (`packages/game-data/src/public-view.ts`), compared on
  name, variant, description, stats, data and refs. Art, search text, the
  content hash and first and last seen are not compared. A record hidden in
  the version before and released now is added; one released before and
  hidden or gone now is removed. A change document never names a record that
  was hidden in its version.
- Field paths are stable (`packages/game-data/src/field-diff.ts`):
  `stats.Damage` (stats by label), `data.drops[weapon:old_sword].chance` (list
  items that are a reference or carry an id, key or ref by that identity, so a
  reorder is not a change), `data.steps[0].text` (other lists by index).
- Release days: the `--released` day of the version, else the table in
  `packages/game-data/src/release-dates.ts` (store listing dates). A version
  in neither has no date; it is never guessed.
- `tools/extract/test/import-order.test.ts` imports three versions in all six
  orders and checks that the records, versions and changes come out the same.

## Game API

All routes are read only and live under `/api` in `apps/server`.

| Route | Returns |
| --- | --- |
| `GET /api/versions` | Imported game versions, newest first, with released counts per kind, `releasedAt` when known, `previousVersion` and `changes` (added, changed, removed against it) |
| `GET /api/entities/:kind` | List of one kind (`?version=` for an older version) |
| `GET /api/entities/:kind/:slug` | One record with its data, stats and links; a record that left the game answers as it was in its last version, with `removedInVersion` and no art |
| `GET /api/entities/:kind/:slug/history` | `firstVersion`, `sinceOrEarlier` (true when that is the oldest version read), `removedInVersion`, and one entry per version it was added, changed (with its fields) or removed in, newest first |
| `GET /api/search?q=` | Search over all kinds |
| `GET /api/diff/:version` | Added, changed (with their fields) and removed records against the version before, and `linked` names of records the fields refer to |
| `GET /api/sitemap` | Kind and slug of every released record |
| `GET /api/maps/:kind/:slug.png` | Layout image of a released area |
| `GET /api/markers/:kind/:slug` | Light marker list of a released area or rift |
| `GET /api/spawns/:kind/:slug` | Released areas where a monster, boss or event spawns, with its marker ids |
| `GET /api/art/:role/:kind/:slug/:size.webp` | Cover (640, 1280, full) or icon (96, 256) of a released record |
| `GET /api/art/map/:kind/:slug.webp` | Top-down map base of a released area, 16 px per tile |
| `GET /api/art/ui` | Map glyphs, currencies and world icons with their URLs |
| `GET /api/art/ui/:name/:size.webp` | One of those (64, 128) |

Art URLs in responses carry `?v=<content hash>`; with it a picture is cached
for a year, without it for a day. Map markers are in tiles from the top left
corner of the map, so a marker sits at pixel `x * pixelsPerTile`,
`y * pixelsPerTile` of the map base.

## Map markers

A spawn marker is one connected patch of a zone painted on the map's zones
layer (`src/map-zones.ts`), looked up in `csv_logic/zones`. Chaos Fog markers
and their boss spawners come from the map's scripts, landmarks from its
prefabs.

Level designers also paint a key in an empty corner of the zones layer: one or
two tiles of each zone, stacked in columns (for example x 0 to 2, y 0 to 16 on
`c01_m04`, Tangled Tunnels). The game never meets a player there.
`src/import/key-swatches.ts` finds these swatches:

- A zone placement is a key swatch when it covers at most 2 tiles and every one
  of its tiles is at least 16 steps (to any of the 8 neighbours) from the
  nearest ground tile. Ground is every opaque tile of the map's layout image
  (`maps/<map>.png`, written by `run.ts`); blocked tiles are transparent.
- In 14.4.0 every swatch is 24 or more tiles from the ground and every other
  spawn patch at most 8 (ambushes painted into a wall), so 16 sits well inside
  the gap. A patch of 3 or more tiles is never a swatch.
- A swatch of a zone that also has real paint on the same map is dropped.
- A zone painted only as a swatch stays in `map.markers` once, with
  `unplaced: true` and no `bounds`; its x and y are the swatch. The web lists it
  with the area and draws no pin.
- Counts skip unplaced markers: `spawns[].placements` of a creature and
  `markers` and `markerIds` of `GET /api/spawns/:kind/:slug`, which also gives
  `unplaced` as its own count.
- A map without a layout image of its own size has no swatches.

## Campaign names

A campaign's worlds json file has only an editor label ("Campaign 1") and no
text id. The game names worlds with `TID_WORLD_<WorldType>`, and all area
scenes of a campaign carry the `battle_scenes.WorldType` of the world its story
plays in, so `src/import/campaign-names.ts` names a campaign by that text
(14.4.0: `TID_WORLD_DRAGONLING`, "Dragonling World"). "Campaign N" is the
fallback when the scenes do not share one WorldType or it has no text. The
campaign's `data.number` is its `campaignId`, `data.kindLabel` the game's word
for it (`TID_PORTAL_WORLD_TYPE_CAMPAIGN`). Slugs stay `campaign-N`, and an
area's campaign copy keeps its `-campaign-N` slug while its variant shows the
name ("Dragonling World Campaign").

Kinds and their URL segments are in `packages/game-data/src/kinds.ts`; the
response types are in `packages/game-data/src/api.ts`.

## Campaign layout

A campaign's `data.areas` (`CampaignAreaPlacement`) places each of its areas
on one campaign map, in tiles and in the axes of an area map: x counts right, y
counts down. `worldX, worldY` is the area's top left corner, `width, height`
its own map size. A marker at `x, y` of an area map sits at
`worldX + x, worldY + y` on the campaign map, with no scaling. Positions can be
negative; the smallest `worldX` and `worldY` are the campaign map's left and
top edges.

The worlds json counts differently, and `src/import/campaign-layout.ts`
converts it:

- Its layout counts y upwards, and an `openAreas` entry's `worldX, worldY` is
  the area's bottom left corner.
- The area's own map size counts, not the `width` and `height` beside the
  position, which can be stale. In 14.4.0 c01_m03b (Corrupt Spirit Chamber)
  says 52x82, while its map is 52x100; every other area's numbers match its map.
- So `worldX` = raw `worldX`, `worldY` = -(raw `worldY` + map height),
  `width` and `height` = the map's. Without a map file the raw size is used.

Evidence, from 14.4.0 (worlds/6.json and the 11 campaign maps): the
campaign's 11 `teleportNetworks` links each join two areas, and every area has
`pf_teleport_gate` prefabs. Read this way, the closest gate pair of each link
is 2.8 to 40.3 tiles apart (sum 141), and only 3 ground tiles of two areas land
on the same campaign tile (Tangled Tunnels and its interior Ancestral Flame).
Read as y down from the top left corner, the gates are 6.4 to 161.6 tiles
apart (sum 689) and 32 ground tiles clash. With c01_m03b's stale height of 82,
76 tiles clash and its gates sit 18.2 tiles from Tangled Tunnels' and 28.7
from Overgrown Ruins' (2.8 and 12.2 with the map's 100); squeezing its map
into the 52x82 box gives 4.4 and 25.2. The box is neither a crop nor a scale
(a crop of the bottom rows would cut ground rows 82 to 90 and a gate at row
81.5, one of the top rows ground rows 15 to 17): it reads as a stale size, left
over from before the map grew at its top.

Worked example, campaign 1 of 14.4.0:

| Area | Raw worldX, worldY | Map | Placement worldX, worldY | Marker on the area map | On the campaign map |
| --- | --- | --- | --- | --- | --- |
| Temple's Edge (c01_m02) | -29, 153 | 155x175 | -29, -328 | z248 Juggler at 35.5, 133.5 | 6.5, -194.5 |
| Tangled Tunnels (c01_m04) | 96, 11 | 150x150 | 96, -161 | z176 Heavy Boomer at 135.5, 81.5 | 231.5, -79.5 |

Temple's Edge: -(153 + 175) = -328, and (-29 + 35.5, -328 + 133.5) =
(6.5, -194.5). Tangled Tunnels: -(11 + 150) = -161, and (96 + 135.5,
-161 + 81.5) = (231.5, -79.5). The campaign map's top left corner is
(-186, -350) (Landing Zone's left edge, Overgrown Ruins' top), so drawn from
there the two bosses sit at (192.5, 155.5) and (417.5, 270.5). Both land on
their own area's ground when the 11 layout images are drawn at their
placements.

## Tests

```sh
bun run test
```

The art decoder tests build their SC2, SCTX and KTX files in memory. One test
runs astcenc on a constant-colour block; set `ASTCENC` to the binary to run it
(it is skipped when no astcenc is found).

The store and API tests need a MongoDB server. They create a throwaway database
with a unique name and drop it at the end. Set `MOCODB_TEST_DATABASE_URL` to
use another server than the local one on port 27019.
