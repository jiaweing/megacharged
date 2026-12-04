# Game data extract and import

Reads a released mo.co APK and fills the `mocodb` MongoDB database that the
server's game API reads. Run both commands again for every game update.

## Commands

Run from the repo root.

```sh
bun tools/extract/run.ts --apk <apk, apkm, xapk or folder of split apks> --out <folder>
bun tools/extract/import.ts --data <folder written by run.ts> --version <game version>
```

- `run.ts` only unzips and parses. It checks the APK signature, then writes the
  data tables, texts, worlds, maps and a `manifest.json` to the output folder.
- `import.ts` builds the records, decides `released` for each one, and replaces
  the records of that game version. Older versions stay for the patch diff.
- The import writes to `DATABASE_URL`, or to the local database on port 27019
  when it is not set (`packages/db/src/local.ts`).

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

Kinds and their URL segments are in `packages/game-data/src/kinds.ts`; the
response types are in `packages/game-data/src/api.ts`.

## Tests

```sh
bun run test
```

The store and API tests need a MongoDB server. They create a throwaway database
with a unique name and drop it at the end. Set `MOCODB_TEST_DATABASE_URL` to
use another server than the local one on port 27019.
