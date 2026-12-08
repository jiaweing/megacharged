/**
 * Names of the art step's output. Kept apart from the drawing code so the
 * import (which runs where sharp and astcenc are not loaded) can use them.
 */

/** Folder inside the extracted data that holds the art. */
export const ART_DIR = "art";
/** Folder inside ART_DIR that holds the picture files. */
export const ART_FILES_DIR = "files";
/** Hex digits of the content hash in an art file name. */
export const ART_HASH_LENGTH = 20;
/** Name of every file the art step writes: content hash plus ".webp". */
export const ART_FILE_NAME = new RegExp(
	`^[0-9a-f]{${ART_HASH_LENGTH}}\\.webp$`
);

/**
 * Whether a value is the name of a file the art step writes. A name with a
 * folder, a drive or another extension is not one, and neither is anything
 * that is not text (a pattern alone would turn a list into text first).
 */
export const isArtFileName = (name: unknown): name is string =>
	typeof name === "string" && ART_FILE_NAME.test(name);

const SHOWN_NAME_LENGTH = 80;

/** A refused name as an error message shows it: quoted, long ones cut. */
export function shownName(name: unknown): string {
	// JSON.stringify gives undefined for undefined; String() names it.
	const text = typeof name === "string" ? name : String(JSON.stringify(name));
	const cut =
		text.length > SHOWN_NAME_LENGTH
			? `${text.slice(0, SHOWN_NAME_LENGTH)}...`
			: text;
	return typeof name === "string" ? JSON.stringify(cut) : cut;
}
