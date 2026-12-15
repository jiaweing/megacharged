#!/bin/sh
# Puts the files this repo leaves out (paths.txt) back into a checkout, from a
# store that holds each one as <store>/objects/<sha256>:
#
#   sh scripts/private-assets/restore.sh <store> [<checkout>]
#
# The build server runs it before the tests and the site build. Files already
# in place with the right content are left alone. Exits 1 when the store lacks
# a file the manifest lists.
set -eu

store=$1
root=${2:-$(cd "$(dirname "$0")/../.." && pwd)}
manifest="$root/scripts/private-assets/manifest.txt"
cr=$(printf '\r')
missing=0

while IFS= read -r line || [ -n "$line" ]; do
	line=${line%"$cr"}
	case $line in '' | '#'*) continue ;; esac
	sum=${line%%  *}
	path=${line#*  }
	dest="$root/$path"
	if [ -f "$dest" ] && [ "$(sha256sum "$dest" | cut -c1-64)" = "$sum" ]; then
		continue
	fi
	if [ ! -f "$store/objects/$sum" ]; then
		echo "restore.sh: $path ($sum) is not in $store" >&2
		missing=1
		continue
	fi
	mkdir -p "$(dirname "$dest")"
	cp "$store/objects/$sum" "$dest"
done <"$manifest"

exit $missing
