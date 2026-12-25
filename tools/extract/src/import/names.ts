import type { ExtractManifest } from "../extract";

/**
 * The versions and names in the manifest of extracted data are text of a
 * file that can come from another host (the hand-over tarball). The import
 * compares the versions and joins the names into paths, so both are checked
 * before anything else reads them. The art file names have their own check
 * (art-store.ts).
 */

/** Two to five numbers with dots, such as "14.4.0" or "14.4.0.1". */
const VERSION = /^\d{1,6}(?:\.\d{1,6}){1,4}$/;
/** One part of a path: no separator, no control character, no leading dot. */
const PATH_PART = /^[^./\\:\p{Cc}][^/\\:\p{Cc}]*$/u;

export const isVersion = (value: unknown): value is string =>
	typeof value === "string" && VERSION.test(value);

/** True for text that names one file or folder and nothing outside of it. */
export const isPathPart = (value: unknown): value is string =>
	typeof value === "string" && PATH_PART.test(value);

/** A table name can have folders in it, such as "csv_logic/gear". */
const isTableName = (value: unknown): boolean =>
	typeof value === "string" && value.split("/").every(isPathPart);

/** What is wrong with the versions and names of a manifest; undefined when nothing is. */
export function manifestProblem(manifest: ExtractManifest): string | undefined {
	for (const key of ["gameVersion", "contentVersion"] as const) {
		if (!isVersion(manifest[key])) {
			return `${key} ${JSON.stringify(manifest[key])} is not a version`;
		}
	}
	const lists = [
		["tables", isTableName],
		["worlds", isPathPart],
	] as const;
	for (const [key, isName] of lists) {
		const bad = (manifest[key] ?? []).find((name) => !isName(name));
		if (bad !== undefined) {
			return `the name ${JSON.stringify(bad)} in ${key} is not a file name`;
		}
	}
}
