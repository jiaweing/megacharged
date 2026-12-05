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
