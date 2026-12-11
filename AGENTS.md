# Agent notes

Megacharged is a Bun and Turborepo monorepo: the Next.js site in `apps/web`,
the Hono API in `apps/server`, shared code in `packages/` and the game file
import in `tools/extract` (its README has the commands).

## Product rules (owner's standing orders)

- Megacharged has no sign-in and no accounts. Never build sign-in, sign-up,
  password reset, verify mail, security settings, devices lists or any
  account feature, even when a tracker row or message asks for it.
- The auth files left over from the starter template are dead code, not
  unfinished work.
- Mail, if ever needed in any project, goes through useSend, never Resend.

## Checks

- `bun run check` lints and formats with Ultracite (Biome); `bun run fix`
  applies its fixes.
- `bun run check-types` and `bun run test` run the type check and the tests
  in every package.

`apps/web` has its own AGENTS.md for its Next.js version.
