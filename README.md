<p align="center">
  <img src=".github/assets/megacharged-banner.png" alt="Megacharged, the unofficial mo.co field guide" width="100%">
</p>

# Megacharged

An unofficial map and database for mo.co, built from the game's released files. Live at **[mc.jiaweing.com](https://mc.jiaweing.com)**.

<p align="center">
  <img src=".github/assets/screenshot-desktop.png" alt="The Dragonling World map with the Squid Blades record open, on desktop" width="100%">
</p>
<p align="center">
  <img src=".github/assets/screenshot-phone-map.png" alt="The map legend on a phone" width="36%">
  &nbsp;
  <img src=".github/assets/screenshot-phone-boss.png" alt="The Chaos Smasher record on a phone" width="36%">
</p>

## Features

- **Maps** of every area with its bosses, monsters, events, chests, chaos fog and quest spots, spawn timers, a legend to show or hide each kind, and a link for every view.
- **Campaign map** of Dragonling World: each area's ground, its step in the story and the teleport gates between areas.
- **Records** for every boss, monster, area, rift, dojo, weapon, gadget, passive, upgrade core, mutation, weapon skin, outfit, ride, emote, title and landmark, with stats and where to find them.
- **3D models** of bosses, monsters, gear, outfits and rides, converted from the game's own models, golden skins included.
- **Daily jobs** checklist for the campaign areas.
- **Search** across bosses, places and gear.
- **Game versions**: what each update changed, and the history of every record.
- Phone and desktop, light and dark, installable as an app.

## Tech stack

- [Bun](https://bun.sh) workspaces and [Turborepo](https://turborepo.com)
- `apps/web`: [Next.js](https://nextjs.org) 16, React 19, Tailwind CSS 4, [three.js](https://threejs.org) for the models
- `apps/server`: [Hono](https://hono.dev) game API on Bun, MongoDB through Mongoose
- `packages/game-data`: record types and logic shared by the site and the import; `packages/ui`: components and theme
- `tools/extract`: reads the game's APK and imports it into the database
- [Biome](https://biomejs.dev) through Ultracite, `bun test`

## Run it locally

The web app can run against the live game API, so no database or game files are needed.

```sh
bun install
cat > apps/web/.env <<'EOF'
NEXT_PUBLIC_SERVER_URL=http://localhost:3001/live-api
API_INTERNAL_URL=https://mocodb-api.titan.tf
EOF
bun run dev:web
```

Open http://localhost:3001. In development the web server passes `/live-api` on to the live API, so the browser stays on one origin.

Checks, the same ones CI runs:

```sh
bun run check-types
bun run test
bunx turbo run build -F web
bun run check   # lint and format (bun run fix applies the fixes)
```

## How the data is built

No game files are stored in this repo. The import reads a released mo.co APK and fills the MongoDB database the API serves:

1. `tools/extract/run.ts` checks the APK's signature and writes the game's tables, texts, worlds and maps to a folder.
2. `tools/extract/art.ts` cuts the icons, covers and map art from the game's sprite sheets into WebP files.
3. `tools/extract/models.ts` converts the 3D models of bosses, monsters and gear into GLB files.
4. `tools/extract/import.ts` builds the records, links the art and writes one game version to the database. Older versions stay for the change lists and record history.

On a new game version, `tools/extract/update.ts` finds it in the store, extracts it and publishes it without a gap. [tools/extract/README.md](tools/extract/README.md) has every command and option.

The game font (mocoSans, from Supercell's mo.co fan kit) and the slices of real game data some tests use are Supercell's, so they are not in this repo; [scripts/private-assets/paths.txt](scripts/private-assets/paths.txt) lists them. The build server keeps a copy and puts them back before the tests and the site build ([scripts/private-assets/restore.sh](scripts/private-assets/restore.sh)), so the live site and its checks use them. Without the font the titles are set in Golos Text. To see them as on the site, put the OTF files from the kit's `moco_fonts.zip` in `apps/web/public/fonts/moco-sans/`.

## Contributing

Issues and pull requests are welcome. Run the checks above before you open a pull request.

The live site's scripts are minified and have no public source maps. [apps/web/scripts/source-lines/source-lines.sh](apps/web/scripts/source-lines/source-lines.sh) turns a stack from an error report into source lines: it builds that commit once more with maps on the build server and keeps them there.

This is the one Megacharged repo: all work, branches and pull requests happen here, and the live site at [mc.jiaweing.com](https://mc.jiaweing.com) is built from `main`.

Megacharged has no accounts and no sign-in, and that stays so.

## License

The code is [MIT](LICENSE).

Megacharged is an unofficial fan site, not affiliated with or endorsed by Supercell. mo.co and its names, art, models, maps, data and font belong to Supercell and are not covered by the license. See Supercell's [Fan Content Policy](https://www.supercell.com/fan-content-policy).
