# Agent notes

Megacharged is a Bun and Turborepo monorepo: the Next.js site in `apps/web`,
the Hono API in `apps/server`, shared code in `packages/` and the game file
import in `tools/extract` (its README has the commands).

## Checks

- `bun run check` lints and formats with Ultracite (Biome); `bun run fix`
  applies its fixes.
- `bun run check-types` and `bun run test` run the type check and the tests
  in every package.

`apps/web` has its own AGENTS.md for its Next.js version.
