/** URL-safe slug from a stable game key. */
export const slugify = (key: string): string =>
	key
		.normalize("NFKD")
		.replace(/[^\w\s-]/g, "")
		.replace(/[_\s]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.toLowerCase();

const WHITESPACE = /\s+/;

/** Turns a column name such as "NPCSpawnFrequencySec" into "NPC spawn frequency sec". */
export const columnLabel = (column: string): string => {
	const words = column
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.split(WHITESPACE);
	return words
		.map((word, index) => {
			if (word.length > 1 && word === word.toUpperCase()) {
				return word;
			}
			return index === 0
				? word.charAt(0).toUpperCase() + word.slice(1)
				: word.toLowerCase();
		})
		.join(" ");
};

/** Supercell texts mark colour with <cRRGGBB>...</c> and line breaks with \n. */
export const cleanGameText = (text: string): string =>
	text
		.replace(/<c[0-9a-fA-F]*>/g, "")
		.replace(/<\/c>/g, "")
		.replace(/\\n/g, "\n")
		.trim();

/** <BR/>, and the end of a paragraph that another one follows. */
const LINE_TAGS = /<BR\s*\/?>|<\/P>(?=\s*<P>)/gi;
const STYLE_TAGS = /<\/?[BP]>/gi;
const SPACES = / {2,}/g;
const BLANK_LINES = /\n{2,}/g;

/**
 * A text shown as plain lines (quest chat and objectives): cleanGameText
 * without the game's bold (<B>) and paragraph (<P>) tags, with <BR/> and the
 * gap between two paragraphs as a line break. Most texts use <P> inside a
 * sentence, to mark a word, so a <P> on its own breaks no line.
 */
export const plainGameText = (text: string): string =>
	cleanGameText(text.replace(LINE_TAGS, "\n").replace(STYLE_TAGS, ""))
		.replace(SPACES, " ")
		.replace(BLANK_LINES, "\n");

/**
 * A message the game writes in capitals ("FOLLOW THE MAIN QUEST FIRST") as a
 * sentence: lower case with a capital first letter. Mixed case stays as it is.
 */
export const sentenceText = (text: string): string => {
	const clean = cleanGameText(text);
	if (clean !== clean.toUpperCase()) {
		return clean;
	}
	const lower = clean.toLowerCase();
	return lower.charAt(0).toUpperCase() + lower.slice(1);
};

/** Names in the data are often upper case; show them in title case. */
export const displayName = (text: string): string => {
	const clean = cleanGameText(text);
	if (clean !== clean.toUpperCase()) {
		return clean;
	}
	return clean
		.toLowerCase()
		.replace(
			/(^|[\s\-(])(\p{L})/gu,
			(_, lead: string, letter: string) => lead + letter.toUpperCase()
		);
};

const SECONDS_PER_MINUTE = 60;

/**
 * "3 min" or "45 s" for a scene's time limit in seconds (the importer's
 * variant label for same-name scenes whose limits differ).
 */
export const timeLimitLabel = (
	seconds: number | undefined
): string | undefined => {
	if (seconds === undefined || seconds <= 0) {
		return;
	}
	return seconds % SECONDS_PER_MINUTE === 0
		? `${seconds / SECONDS_PER_MINUTE} min`
		: `${seconds} s`;
};
