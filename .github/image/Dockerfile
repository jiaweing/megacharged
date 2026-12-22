# syntax=docker/dockerfile:1
# The live site as one image: the API (Hono on Bun, runs from source like
# `bun run dev:server`), the web app (Next.js) and the game data import
# (tools/extract). The "image" job of .github/workflows/ci.yml builds it from
# a plain export of the commit. Supercell's font is not in it (see
# scripts/private-assets): the live server adds that folder when it takes the
# image. The docs app is not in it either.
#
# Base images are pinned by digest. Bun matches the repo's "packageManager".
# Only what `bun install` reads, so the install layer stays the same (and is
# reused) while these files do.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
 && tar -cf - package.json bun.lock bunfig.toml apps/*/package.json packages/*/package.json tools/*/package.json \
  | tar -xf - -C /out

FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS platform
COPY --from=oven/bun:1.4.4-alpine@sha256:4cf82f5686b196504fe119db3fcd9185b191f82ece82c40680e597228ec6070a /usr/local/bin/bun /usr/local/bin/bun
# Fixed uid/gid, no login shell.
RUN addgroup -g 10001 -S mocodb && adduser -u 10001 -S -G mocodb -h /home/mocodb -s /sbin/nologin mocodb \
 && apk add --no-cache tini \
 && mkdir -p /app && chown -R mocodb:mocodb /app
USER mocodb
WORKDIR /app
ENV HOME=/home/mocodb \
    NEXT_TELEMETRY_DISABLED=1 \
    DO_NOT_TRACK=1
COPY --chown=mocodb:mocodb --from=manifests /out/ ./
# Only the workspaces the site needs. --ignore-scripts skips the root
# postinstall (env types for every app, husky); the three that matter follow.
RUN bun install --frozen-lockfile --ignore-scripts \
      --filter server --filter web \
      --filter '@mocodb/auth' --filter '@mocodb/db' --filter '@mocodb/game-data' \
      --filter '@mocodb/ui' --filter '@mocodb/config' --filter '@mocodb/extract' \
 && rm -rf /home/mocodb/.bun/install/cache
COPY --chown=mocodb:mocodb . .
RUN cd apps/server && bun run env:generate \
 && bun x varlock codegen --path ../../packages/db/ \
 && cd ../web && bun run env:generate

ARG NEXT_PUBLIC_SERVER_URL
ENV NEXT_PUBLIC_SERVER_URL=${NEXT_PUBLIC_SERVER_URL}
# The check job has already checked the types of this commit, so the image
# build skips Next's own type check. Build-time only. The build fails here if
# the anchor is gone.
COPY --chown=mocodb:mocodb <<'PATCH' /tmp/skip-types.mjs
import { readFileSync, writeFileSync } from "node:fs";
const file = "apps/web/next.config.ts";
const anchor = "typedRoutes: true,";
const source = readFileSync(file, "utf8");
if (!source.includes(anchor)) {
	throw new Error(`${file}: anchor "${anchor}" not found`);
}
writeFileSync(
	file,
	source.replace(anchor, `${anchor}\n\ttypescript: { ignoreBuildErrors: true },`)
);
PATCH
RUN node /tmp/skip-types.mjs
RUN test -n "$NEXT_PUBLIC_SERVER_URL" \
 && cd apps/web \
 && NODE_ENV=production NODE_OPTIONS=--max-old-space-size=4096 bun run build --webpack \
 && rm -rf .next/cache
STOPSIGNAL SIGTERM
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["bun", "--version"]
