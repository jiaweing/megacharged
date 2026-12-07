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

### Model stills

```sh
bun tools/extract/stills.ts --data <folder after models.ts> --browser <headless chromium> [--cache <folder kept between runs>]
```

- `stills.ts` draws one still per model file of `art/models.json`, after the
  models step: square, transparent, with the camera, lights and pose of the
  site's model viewer (`apps/web/src/components/game/model-stage.ts`; the
  page `model-still.ts` is bundled with three.js and run in the browser). It
  writes WebP at 1x (256 px) and 2x (512 px) into `art/files`, named by
  content hash like the other art, plus the main colour and a tiny blurred
  copy, and lists them in `art/stills.json` by model file.
- A model whose file (its content hash) already has a still of the current
  rule (`STILL_RULE` in `src/stills/manifest.ts`) in the data folder or the
  cache folder is not drawn again. Bump the rule when the camera, lights,
  pose, sizes or encoding change.
- The browser is a local program like astcenc (`--browser` or
  `MOCODB_STILLS_BROWSER`), for example Playwright's
  `chrome-headless-shell`. It is driven over a pipe (no port), opens only
  about:blank with our bundled page, and draws with SwiftShader, so the
  pixels do not depend on a GPU.
- `import.ts` links each still to the records of its model (`art.still`)
  and copies its files with the other art. The server serves them at
  `/api/art/still/<kind>/<slug>/<1x|2x>.webp`; lists carry `still` and
  `modelUrl`.
- For the update job, `src/update/model-steps.ts` runs the steps "models"
  (the same `extractModels` as `models.ts`) and then "stills" (the same
  `renderStills` as `stills.ts`) on the run's data folder, after the art
  step, with the stills cache in `<work dir>/stills-cache`: a new game
  version draws only the models whose file changed. Its tools come from
  `MOCODB_MODELS_DECODER`, `MOCODB_MODELS_PYTHON` and
  `MOCODB_STILLS_BROWSER` (all three, or none for a job without models and
  stills; with only some the job stops at the start).

For 14.4.0 the step draws 232 stills (one per distinct model file).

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

## Automatic updates

`bun tools/extract/update.ts <command>` finds a new game version, turns it
into data and art and publishes it without an empty window. The code is in
`src/update/`. The work is split over two hosts: build-1 downloads and
extracts (it has the disk and memory for the 3.9 GB bundle), the titan.tf box
checks and imports (in the live `mocodb-platform` image).

| Command | Where | What it does |
| --- | --- | --- |
| `check` | box | One GET of the Google Play page, compared with the live version; writes the state record. |
| `fetch` | build-1 | When the store has a newer version, downloads its XAPK from APKPure into the inbox (limits below). |
| `extract` | build-1 | Takes the inbox file (or `--apk`), checks the pinned signature of every APK and that the bundle holds the store version, extracts, draws the art and writes the hand-over tarball plus a JSON file next to it. |
| `import --from <tarball> --sha256 <hex>` | box | Checks the SHA-256 before unpacking, refuses paths that leave the unpack folder, then brakes, diff, import, publish. |
| `import --stdin --sha256 <hex>` | box | The same with the tarball on stdin (size cap `MOCODB_UPDATE_MAX_TARBALL_MB`). |
| `forced-import` | box | For the SSH forced command: the SHA-256 only from `SSH_ORIGINAL_COMMAND`, the tarball only from stdin, no arguments. |
| `run` | one host | check, game file, verify, extract, art, brakes, diff, import, publish in one go (local use and the proof). |

Flags: `--apk <file or folder>` takes that game file instead of the inbox (it
is never moved or deleted), `--force` processes the bundle's own version even
when it is not newer (the store is not asked), `--dry-run` does everything
except writing to the database, the art folder, the inbox and the state, and
`--accept <brake>` lets a person override one named brake (repeatable).
`extract` also takes `--out <folder>` (default `<work dir>/handover`).

### Environment

| Variable | Default | Used by |
| --- | --- | --- |
| `DATABASE_URL` | local port 27019 | check, import, forced-import, run; fetch and extract keep their state in the database only when it is set, else in `state.json` in the work folder. Only host and database name are ever printed. |
| `ART_DIR` | none | import, run (the folder the server serves art from) |
| `ASTCENC` | none | extract, run (absolute path of the astcenc binary) |
| `MOCODB_MODELS_DECODER` | none | the models step (Supercell-Flat-Converter checkout at `DECODER_COMMIT`); set with the next two or not at all |
| `MOCODB_MODELS_PYTHON` | none | the models step (Python with the converter's requirements) |
| `MOCODB_STILLS_BROWSER` | none | the still step (headless Chromium, such as `chrome-headless-shell`) |
| `MOCODB_UPDATE_INBOX` | none | fetch, extract, run |
| `MOCODB_UPDATE_WORK_DIR` | `<os temp>/mocodb-update` | all (lock, per-run folder, hand-over output) |
| `MOCODB_UPDATE_NEW_RECORDS` | `gate` | `hold` keeps every record whose key is not in the live version hidden unless the allowlist releases it |
| `MOCODB_UPDATE_MIN_FREE_GB` | 10 | free disk fetch, extract and run need before they start (import needs 1 GB) |
| `MOCODB_UPDATE_MAX_TARBALL_MB` | 512 | size cap of a tarball on stdin |
| `MOCODB_UPDATE_STATUS_URL` | none | fetch, and extract with an empty inbox, read the live version from this `GET /api/status` URL when there is no database |
| `SSH_ORIGINAL_COMMAND` | set by sshd | forced-import |

### Exit codes and summary

| Code | Result |
| --- | --- |
| 0 | `up-to-date`, `downloaded`, `extracted`, `imported`, `identical` ("identical, nothing written"), `would-import` (dry run) |
| 1 | `failed` or `rejected` (the game file failed the signature or version check) |
| 10 | `waiting`: a newer store version and no game file for it yet |
| 11 | `check-failed`: the store page could not be read or parsed (never "no new version") |
| 12 | `brake-tripped`: nothing published, the reasons are in `brakes` |
| 13 | `refused`: a bad SHA-256, `SSH_ORIGINAL_COMMAND` not exactly 64 lower-case hex digits, an argument to forced-import, a tarball over the cap or with an escaping path; nothing imported |

Progress lines go to stdout and the last line is always one JSON summary
(`packages/game-data/src/update.ts`, `UpdateSummary`): result, exit code,
versions, bundle (file, SHA-256, size), counts, diff, brakes, `newlyVisible`
(kind, name and slug of every record shown for the first time), the steps
with seconds and peak memory (`peakRssMb`, and `childPeakRssMb` for astcenc),
and `notify`. `notify` is true only the first time an event is seen for a
version (waiting, imported, rejected, a failed check, a tripped brake, a
skipped game file), so a schedule does not report the same thing every 6
hours. Waiting for a game file is one event whatever the reason (nothing
tried yet, the download failed, or it was given up), and the wait after a
rejected file is not reported again. A good run makes failures reportable
again. The state record is `update_state` and the last 50 runs are in
`update_runs`.

### Brakes

Checked before anything is published; a tripped brake means no publish and
exit 12. `missing-table`: a required table file is missing. `record-drop`: the
records or released records of a kind fall below 70% of the live version's.
`unreadable-growth`: more than 5 unreadable files over the live version's.
`art-drop`: no art manifest, or fewer than 70% of the live version's pictures.
Every tripped brake is listed, also when a required table is missing (then the
records cannot be built, and `note` says that `record-drop` and the picture
count were not checked). A live version imported before the unreadable file
count was kept has no baseline: `unreadable-growth` is skipped and `note` says
"no baseline"; every import now keeps the count.

### The inbox

Put one game file (`.apkm`, `.xapk`, `.apks` or `.apk`) into the inbox. Its
version is read from inside the bundle, never from the file name. Files
younger than 2 minutes and names ending in `.part`, `.tmp` or `.crdownload` are
left alone. After a good extract or run the file is deleted (its SHA-256, size
and version stay in the run record); a file that fails the signature or
version check moves to `inbox/rejected` with a `.reason.txt` next to it.
A file that trips a brake or fails in extract or import stays in the inbox,
and the job remembers its SHA-256: later runs do not unpack it again (the
summary says so, `notify` the first time) until a person runs with `--force`
or `--accept <brake>`, or replaces the file. A failure that had nothing to do
with the file (the database was away during the import) needs the same
`--force` once the cause is fixed. `extract` with an empty inbox
reports `up-to-date` (exit 0) when the store version is already live.

`fetch` downloads `https://d.apkpure.com/b/XAPK/com.supercell.moco?version=latest`
with browser headers (approved by the site owner) into
`mo.co-<version>.xapk.part` and renames it when the whole zip is there. Limits:
one download per store version (a success or a hard failure is recorded in the
state record and not repeated), at most 2 retries per run after 2 and 5
minutes, the version is given up after 3 failed runs, a broken download
resumes with a range request when the server answers 206. An HTML page, a bot
check or a body that is not a zip is a failure and is never worked around.
Before downloading, one HEAD request asks which version the mirror offers
(the file name in `Content-Disposition`, or in the final URL after
redirects). When that is older than the store version, nothing is downloaded
and the attempt is recorded as "mirror not updated yet": retried next run and
not counted towards the 3 failed runs. A downloaded bundle that holds an
older version than the store's counts the same way: it is deleted (its
`.reason.txt` stays in `inbox/rejected`) and the next run downloads again.

### On build-1 (updater image)

```sh
docker build -f tools/extract/Dockerfile -t mocodb-updater .
docker run --rm \
  -e MOCODB_UPDATE_STATUS_URL=https://mocodb.titan.tf/api/status \
  -v /home/build/mocodb-inbox:/inbox -v <work folder>:/work \
  mocodb-updater fetch
docker run --rm \
  -e MOCODB_UPDATE_STATUS_URL=https://mocodb.titan.tf/api/status \
  -v /home/build/mocodb-inbox:/inbox -v <work folder>:/work \
  mocodb-updater extract
```

The image (Bun 1.4.4 and astcenc 5.7.1 pinned by digest and SHA-256, runs as
uid 10001) sets `ASTCENC`, `ART_DIR=/data/art`, `MOCODB_UPDATE_INBOX=/inbox`
and `MOCODB_UPDATE_WORK_DIR=/work`. Both mounted folders must be writable by
uid 10001. Choose `--memory` from the measured peaks of the proof run. `extract` writes `mocodb-<content version>.tar.gz` and
`mocodb-<content version>.json` (game and content version, tarball SHA-256
and size, bundle SHA-256, signer certificate, step timings and memory peaks)
into `/work/handover`. The tarball holds only what the import reads
(manifest, tables, localization, worlds, maps, events, art).

### On the titan.tf box (mocodb-platform image)

The import needs nothing beyond the platform image: the tarball is unpacked
by our own code, and sharp and astcenc are never loaded. Temporary files go
under `MOCODB_UPDATE_WORK_DIR`; mount a work folder owned by uid 10001 so the
lock is shared by the timer and the SSH import:

```sh
docker run --rm --network mocodb_mocodb \
  --env-file /etc/dokploy/mocodb/secrets/api.env \
  --user 10001:10001 --memory 800m \
  -e MOCODB_UPDATE_WORK_DIR=/work -v /var/lib/mocodb/update:/work \
  -v <folder with the tarball>:/import:ro -v /var/lib/mocodb/art:/data/art \
  -e ART_DIR=/data/art \
  mocodb-platform:<tag> \
  bun tools/extract/update.ts import --from /import/mocodb-<content version>.tar.gz --sha256 <sha256>
```

`check` is the same command with `check` and without the tarball and art
mounts. With the tarball on stdin, add `-i` and use
`import --stdin --sha256 <sha256> < mocodb-<content version>.tar.gz`.

The forced SSH command for build-1's key, one line in `authorized_keys` of
the import user on the box:

```text
command="docker run --rm -i --network mocodb_mocodb --env-file /etc/dokploy/mocodb/secrets/api.env --user 10001:10001 --memory 800m -e SSH_ORIGINAL_COMMAND -e MOCODB_UPDATE_WORK_DIR=/work -v /var/lib/mocodb/update:/work -e ART_DIR=/data/art -v /var/lib/mocodb/art:/data/art mocodb-platform:<tag> bun tools/extract/update.ts forced-import",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 <build-1 public key>
```

build-1 then sends `ssh <box> <sha256> < mocodb-<content version>.tar.gz`.
sshd puts the requested command (the SHA-256) into `SSH_ORIGINAL_COMMAND`;
anything that is not exactly 64 lower-case hex digits is refused with exit 13
and nothing is imported.

`DATABASE_URL` comes from the env file and points at `mongo:27017`, database
`mocodb`. A run reads the newest live version on the next request; no API
restart.

### Stopping the job

Stop the timer (`systemctl stop` / `disable` of Infra's unit) and remove the
forced command line from `authorized_keys`. A running import can be stopped
at any point: nothing of a version is visible before its last write marks it
live, and the next run drops the half-written version and starts clean. One
run at a time: `update.lock` in the work folder holds the owner's command,
host and pid, and the owner touches the file every minute. A lock is taken
over when its file has not been touched for 10 minutes (whatever host wrote
it, so a killed container blocks the next run for at most 10 minutes), or at
once when its process is gone on the same host. The run that takes the lock
also removes the `run-*` folders killed runs left in the work folder.

### What the job guarantees

- Nothing of a new version is visible before the last write of its import
  marks it live; a run killed before that leaves the site on the previous
  version, and the next run drops the half-written one and starts clean.
- A second run on the same data writes nothing ("identical, nothing written").
- No version is published while a brake is tripped, unless a person accepts
  that brake by name.
- One exception, inherent in replacing records key by key: a forced
  re-import (`--force`) of the version that is already live writes over its
  live records in place. If that run is killed in the middle, the live
  version is left with a mix of old and new records (each record whole, but
  not all from the same import) until the same forced import is run again
  to the end. A new version never has this window.

### What the job never does

- It never installs or runs the APK and never calls a Supercell server.
- It never solves a CAPTCHA, uses a proxy or unblocker, or works around a bot
  check; it downloads from APKPure only within the limits above.
- It never publishes a bundle whose APKs are not all signed with the pinned
  Supercell certificate, or that holds another version than the store's
  (unless forced by a person).
- It never changes the release gate; hold mode only hides more.
- It never prints `DATABASE_URL` or any secret, only host and database name.
- It never deletes or moves a file given with `--apk`.

### Proof tools

`example-version.ts` imports extracted data relabelled as an older EXAMPLE
version (no art, the last 5 released records left out) into a scratch
database, so a following `run` shows the new-version path. It refuses a
database named `mocodb`, and `--drop-database` drops the scratch database
afterwards:

```sh
DATABASE_URL=<scratch> bun tools/extract/example-version.ts --data <folder written by run.ts> --version 14.3.0
DATABASE_URL=<scratch> bun tools/extract/example-version.ts --drop-database
```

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
| `GET /api/versions` | Live game versions, newest first, with released counts per kind, `releasedAt` when known, `previousVersion` and `changes` (added, changed, removed against it) |
| `GET /api/status` | The live version: game and content version, `updatedAt`, `checkedAt`, and `storeVersion` and `waitingFor` from the update job (read from the database at most once per 5 minutes per server process) |
| `GET /api/entities/:kind` | List of one kind (`?version=` for an older version) |
| `GET /api/entities/:kind/:slug` | One record with its data, stats and links; a record that left the game answers as it was in its last version, with `removedInVersion` and no art |
| `GET /api/entities/:kind/:slug/history` | `firstVersion`, `sinceOrEarlier` (true when that is the oldest version read), `removedInVersion`, and one entry per version it was added, changed (with its fields) or removed in, newest first |
| `GET /api/search?q=` | Search over all kinds |
| `GET /api/diff/:version` | Added, changed (with their fields) and removed records against the version before, and `linked` names of records the fields refer to |
| `GET /api/sitemap` | Kind and slug of every released record |
| `GET /api/maps/:kind/:slug.png` | Layout image of a released area |
| `GET /api/markers/:kind/:slug` | Light marker list of a released area, rift or dojo |
| `GET /api/spawns/:kind/:slug` | Released areas where a monster, boss or event spawns, with its marker ids |
| `GET /api/quests` | Released story quests and questlines with their steps (`?campaign=`, one of `?area=`, `?rift=`, `?dojo=`, `?version=`) |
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

## Map zones

`map.zones` of an area, rift or dojo record holds every area of its map that
the game data gives a real shape (`MapZone` in
`packages/game-data/src/zone.ts`, built by `src/import/zones.ts`). Shapes are
rings in tiles from the top left corner of the map, like markers; `center` is
the inside point furthest from the edge (polylabel), `room` its distance to
the edge. Read from 14.4.0:

| Kind | File and fields | Shape |
| --- | --- | --- |
| `chaosFog` | map script object, `encounters[]`: `encArea` boxes `[x, y, w, h]` plus `areaDiagonals` half tiles `[x, y, corner]` (1 top left, 2 top right, 3 bottom right, 4 bottom left) | tile outline, holes kept |
| `safeZone` | map script object, `safeZones` boxes `[x, y, w, h]`, one zone per connected piece | tile outline |
| `questArea` | quest steps of the map scripts, `objectives[].areaPolygon` (points in tiles), else `objectives[].area` `[x, y, size]` | polygon as drawn, else a circle of radius `size / 2` around the centre of tile `x, y` |

Unlock rules come from the encounter's `unblockedBy` `[type, code, step]`:
type 2 waits for the encounter with that code, types 3 and 4 for a quest step
of the character whose prefab has that code; `blockedMsg` and
`hiddenUntilUnblocked` are kept as written.

Only the campaign maps (`c01_*`) and test or disabled maps carry map scripts
in 14.4.0, so rifts, dojos and other areas have no zones. What the data gives
only as a point stays a marker: Chaos Fog entry spots (`nexus`, `lobby`), boss
spawners (`encounters[].spawners[]` x, y), every prefab (mo.co stations, fast
travel points, teleport gates, chests, quest characters, traders, rift
entrances, viewpoints) and the editor's `markerLayers`. Spawn patches already
have their painted outline on the marker (`bounds`, `outline`).

Left out on purpose: `worlds/*.json` `openAreas[].encounters[].encArea` and
`terrainAreas` belong to scenes that only appear in worlds with
`disabled: true` (W01_OA01, W01_OA04, two Cat World copies, SLICE1_JOSHTEST),
so those scenes are not released; the map script `layers[].paints[].rects` of
c01_m05 and c01_m07b are light and water effects that a quest step fades in,
scenery rather than a place.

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
response types are in `packages/game-data/src/api.ts`. The data of rifts and
dojos, story quests and questlines (with the questlines in `/api/quests`) is
described in [API.md](API.md), sections "Rifts and dojos", "Story quests" and
"Questlines in /api/quests", with what the game files do not hold.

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
