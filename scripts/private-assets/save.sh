#!/bin/sh
# Copies the files of paths.txt from a checkout that has them into a store
# (<store>/objects/<sha256>) and rewrites manifest.txt to match. Run it after
# changing one of those files, then commit manifest.txt:
#
#   sh scripts/private-assets/save.sh <store> [<checkout>]
set -eu

store=$1
root=${2:-$(cd "$(dirname "$0")/../.." && pwd)}
dir="$root/scripts/private-assets"

mkdir -p "$store/objects"
grep -v -e '^#' -e '^[[:space:]]*$' "$dir/paths.txt" | tr -d '\r' | while IFS= read -r path; do
	if [ ! -e "$root/$path" ]; then
		echo "save.sh: $path is not in $root" >&2
		exit 1
	fi
	(cd "$root" && find "$path" -type f)
done | sort | while IFS= read -r path; do
	sum=$(sha256sum "$root/$path" | cut -c1-64)
	[ -f "$store/objects/$sum" ] || cp "$root/$path" "$store/objects/$sum"
	printf '%s  %s\n' "$sum" "$path"
done >"$dir/manifest.txt.new"

mv "$dir/manifest.txt.new" "$dir/manifest.txt"
echo "save.sh: $(wc -l <"$dir/manifest.txt") files in $store"
