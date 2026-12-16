#!/bin/sh
# Prints the source lines of a stack from the live site, whose scripts are
# minified and served without source maps:
#
#   DOCKERFILE=<the site's Dockerfile> NEXT_PUBLIC_SERVER_URL=<the live API> \
#     sh source-lines.sh <commit> < stack.txt
#
# <commit> is the report's "build". The input is the stack, or the report's
# whole line from the web server's log. The first stack of a commit builds the
# site once more with source maps (about a minute on the build server) and
# keeps them in $SOURCE_LINES_DIR/<commit>; the built image is thrown away, so
# no map is ever served. The code of that build is the same as the live one,
# byte for byte.
#
#   REPO              git folder that holds the commit (this checkout)
#   PRIVATE_ASSETS    store for scripts/private-assets/restore.sh (none)
#   SOURCE_LINES_DIR  where the maps are kept (~/source-lines)
set -eu

here=$(cd "$(dirname "$0")" && pwd)
repo=${REPO:-$here}
commit=$(git -C "$repo" rev-parse --verify --quiet "${1:?commit}^{commit}") || {
	echo "source-lines.sh: no commit $1 in $repo" >&2
	exit 2
}
kept=${SOURCE_LINES_DIR:-$HOME/source-lines}
maps=$kept/$commit
keep=5

make_maps() {
	: "${DOCKERFILE:?the Dockerfile of the site image}" "${NEXT_PUBLIC_SERVER_URL:?the live API address}"
	work=$(mktemp -d)
	image=source-lines:$commit
	trap 'rm -rf "$work"; docker image rm -f "$image" >/dev/null 2>&1 || true' EXIT
	mkdir "$work/src" "$work/maps"
	git -C "$repo" archive "$commit" | tar -x -C "$work/src"
	if [ -n "${PRIVATE_ASSETS:-}" ]; then
		sh "$work/src/scripts/private-assets/restore.sh" "$PRIVATE_ASSETS" "$work/src"
	fi
	config=$work/src/apps/web/next.config.ts
	sed -i 's/^\([[:space:]]*\)reactCompiler: true,/&\n\1productionBrowserSourceMaps: true,/' "$config"
	grep -q productionBrowserSourceMaps "$config" || {
		echo "source-lines.sh: could not turn source maps on in next.config.ts" >&2
		exit 1
	}
	docker build -q --target platform -f "$DOCKERFILE" \
		--build-arg NEXT_PUBLIC_SERVER_URL="$NEXT_PUBLIC_SERVER_URL" \
		--build-arg NODE_HEAP_MB=4096 -t "$image" "$work/src" >&2
	docker run --rm --entrypoint sh "$image" -c \
		'cd /app/apps/web/.next/static && find chunks -name "*.js.map" | tar -cf - -T -' |
		tar -x -C "$work/maps"
	[ -d "$work/maps/chunks" ] || {
		echo "source-lines.sh: the build made no source maps" >&2
		exit 1
	}
	mkdir -p "$kept"
	rm -rf "$maps"
	mv "$work/maps" "$maps"
	# Only the newest few commits are kept.
	ls -1t "$kept" | grep -E '^[0-9a-f]{40}$' | tail -n +$((keep + 1)) |
		while read -r old; do
			rm -rf "${kept:?}/$old"
		done
}

if [ ! -d "$maps" ]; then
	echo "source-lines.sh: building $commit with source maps" >&2
	make_maps </dev/null
fi
bun "$here/read-stack.ts" "$maps"
