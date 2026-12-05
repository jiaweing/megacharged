# Game data extract and import

Reads a released mo.co APK and fills the `mocodb` MongoDB database that the
server's game API reads. Run both commands again for every game update.

## Commands

Run from the repo root.

```sh
bun tools/extract/run.ts --apk <apk, apkm, xapk or folder of split apks> --out <folder>
bun tools/extract/art.ts --apk <same apk> --data <folder written by run.ts> --astcenc <path to astcenc>
bun tools/extract/import.ts --data <folder written by run.ts> --version <game version> --art-dir <ART_DIR>
```

- `run.ts` only unzips and parses. It checks the APK signature, then writes the
  data tables, texts, worlds, maps and a `manifest.json` to the output folder.
- `import.ts` builds the records, decides `released` for each one, and replaces
  the records of that game version. Older versions stay for the patch diff.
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

## Game API

All routes are read only and live under `/api` in `apps/server`.

| Route | Returns |
| --- | --- |
| `GET /api/versions` | Imported game versions with released counts per kind |
| `GET /api/entities/:kind` | List of one kind (`?version=` for an older version) |
| `GET /api/entities/:kind/:slug` | One record with its data, stats and links |
| `GET /api/search?q=` | Search over all kinds |
| `GET /api/diff/:version` | Added, changed and removed records against the version before |
| `GET /api/sitemap` | Kind and slug of every released record |
| `GET /api/maps/:kind/:slug.png` | Layout image of a released area |
| `GET /api/markers/:kind/:slug` | Light marker list of a released area or rift; for a campaign, every released area's markers on the campaign map (see "Campaign map") |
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

## Campaign map

A campaign's `data.areas` places each area on the campaign layout
(`worldX`, `worldY`, from the worlds json). The layout counts y upwards and
`worldX`, `worldY` is the area's bottom left corner; the area's own map rows
run down from its top, like every area map. Use the height of the area's map
(`data.map.height`), not the placement's: in 14.4.0 the placement of c01_m03b
says 82 tiles, its map is 100. The transform is a translation per area, in
`packages/game-data/src/campaign-map.ts` (web and server use the same code):

- `left` = smallest `worldX`, `top` = largest `worldY + map height` of the
  campaign's areas; the map is `right - left` wide and `top - bottom` high.
- An area's top left corner on the campaign map is
  `(worldX - left, top - (worldY + map height))`.
- A marker at `(x, y)` on the area's map is at that corner plus `(x, y)`.

Worked example, campaign 1 of 14.4.0: `left` = -186 (Landing Zone), `top` =
350 (Overgrown Ruins, 167 + 183), so the map is 466 by 543 tiles.

- Temple's Edge (worldX -29, worldY 153, map 155 x 175): corner (157, 22).
  Its boss marker z248 Juggler at (35.5, 133.5) is at (192.5, 155.5).
- Tangled Tunnels (worldX 96, worldY 11, map 150 x 150): corner (282, 189).
  Its boss marker z176 Heavy Boomer at (135.5, 81.5) is at (417.5, 270.5).

Both points fall on ground when the areas' layout images are drawn at their
corners. Proof that y counts upwards: the campaign's teleport networks join
gates of two areas, and with this transform each joined pair of gate props
lies 3 to 40 tiles apart (sum over the 11 pairs 141 tiles), against 6 to 162
(sum 689) with y counted down.

`GET /api/markers/campaign/:slug` gives it in one answer: `width` and `height`
of the campaign map, `areas` (each released area's `ref`, its place `x`, `y`,
`width`, `height`, `mapImageUrl` and `mapArtUrl`), and `markers` in campaign
map tiles, the light marker shape of an area map plus `area`, the area's slug.
Unplaced markers come with `unplaced: true`, moved like the others. For
14.4.0: 11 areas, 2,620 markers, 620 kB of JSON, 30 kB gzipped.

Kinds and their URL segments are in `packages/game-data/src/kinds.ts`; the
response types are in `packages/game-data/src/api.ts`.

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
