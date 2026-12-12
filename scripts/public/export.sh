#!/bin/sh
# Writes the public copy of this repo: every file of HEAD in the given
# checkout except the paths in scripts/public/exclude.txt.
#
#   sh scripts/public/export.sh <checkout> <output folder>
#
# The sync workflow (.github/workflows/sync.yml) runs it in the public repo.
set -eu

src=$1
out=$2
list="$src/scripts/public/exclude.txt"

paths=$(grep -v -e '^#' -e '^[[:space:]]*$' "$list")

set -- HEAD -- .
for path in $paths; do
	set -- "$@" ":(exclude)$path"
done

mkdir -p "$out"
git -C "$src" archive --format=tar "$@" | tar -x -C "$out"

# The export must not hold any excluded path.
for path in $paths; do
	if [ -e "$out/$path" ]; then
		echo "export.sh: $path is still in the export" >&2
		exit 1
	fi
done
