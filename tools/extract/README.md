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

## Live import (mocodb.titan.tf)

How the live site gets a new import, as Infra runs it on the titan.tf box:

1. The import runs as a one-off container of the live `mocodb-platform`
   image. The extracted data folder (from `run.ts` and `art.ts`) and
   `secrets/api.env` are copied into a temporary folder on the box, and the
   data folder is mounted read-only. The 03:00 SGT import of 5 Dec 2026 ran
   this way without art, and the art import of 13:55 SGT the same day with
   art:

   ```sh
   docker run --rm --network mocodb_mocodb \
     --env-file /etc/dokploy/mocodb/secrets/api.env \
     --user 10001:10001 --memory 800m \
     -v <data folder>:/import:ro -v /var/lib/mocodb/art:/data/art \
     mocodb-platform:<tag> \
     bun tools/extract/import.ts --data /import --version <game version> --art-dir /data/art
   ```

2. The compose project is `mocodb` in `/etc/dokploy/mocodb`, and the API is its
   service `api` (container `mocodb-api-1`). The `mocodb-platform` image has
   Bun 1.4.4 and this repo's `tools/extract` with the `@mocodb/extract`
   workspace installed, so the import runs inside it, not from a checkout on
   the host.
3. The art folder is `/var/lib/mocodb/art` on the host, owned by uid 10001.
   The API mounts it read-only at `/data/art` with `ART_DIR=/data/art`; the
   import mounts it read-write. For 14.4.0 it holds 637 files (17 MB).
4. `DATABASE_URL` (in `secrets/api.env`) points at the compose service
   `mongo`, port 27017, database `mocodb`, on the network `mocodb_mocodb`.

The import needs no API restart: the API reads the newest version on the next
request (its responses are cached for up to 5 minutes).

Evidence (Infra, 5 Dec 2026): on the titan.tf box, `secrets/api.env` (host part
only), `docker-compose.yml`, `find /var/lib/mocodb/art` and
`/var/log/mocodb-art-ship.log`; the live `/api/versions` showed area 60, rift
497, imported 05:55:19 UTC.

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
