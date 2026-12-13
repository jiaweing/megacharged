/**
 * How the site search picks and orders records for a query. Each word of the
 * query has to match the record: in its name (whole word, start of a word,
 * then anywhere in a word), else at the start of a word in the rest of its
 * search text (key, description, keywords), else in its name with a letter or
 * two off. A whole name typed out comes first, then names that start with the
 * query, then the rest by how well their worst word matched.
 */

/** What the ranking reads of a record. */
export interface SearchCandidate {
	/**
	 * What tells records apart when they match a query equally well and
	 * share a name and variant ("kind:key"), so they come back in the same
	 * order however they were read.
	 */
	key?: string;
	name: string;
	/** All the words the record is found by, lower case, name included. */
	text: string;
	variant?: string;
}

/** Shorter query words match only at the start of a name word. */
const LOOSE_MIN = 3;
/** Shorter query words are never matched with letters off. */
const FUZZY_MIN = 4;
/** Query words this long may be two letters off, shorter ones one. */
const FUZZY_TWO = 8;

const MARKS = /\p{M}/gu;
const APOSTROPHES = /['’`]/g;
const NOT_WORD = /[^\p{L}\p{N}]+/u;

/** Lower case words of a text, without accents or apostrophes. */
export function searchWords(text: string): string[] {
	return text
		.normalize("NFKD")
		.replace(MARKS, "")
		.replace(APOSTROPHES, "")
		.toLowerCase()
		.split(NOT_WORD)
		.filter(Boolean);
}

/** How many letters a query word of this length may be off. */
export const fuzzyBudget = (length: number): number => {
	if (length < FUZZY_MIN) {
		return 0;
	}
	return length < FUZZY_TWO ? 1 : 2;
};

/**
 * Letters to add, drop, change or swap with a neighbour to turn `a` into
 * `b`, or `limit + 1` once it is sure to be more than `limit`.
 */
export function editDistance(a: string, b: string, limit: number): number {
	if (Math.abs(a.length - b.length) > limit) {
		return limit + 1;
	}
	let before: number[] = [];
	let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i += 1) {
		const current = [i];
		let rowBest = i;
		for (let j = 1; j <= b.length; j += 1) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let value = Math.min(
				(previous[j] ?? 0) + 1,
				(current[j - 1] ?? 0) + 1,
				(previous[j - 1] ?? 0) + cost
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				value = Math.min(value, (before[j - 2] ?? 0) + 1);
			}
			current.push(value);
			rowBest = Math.min(rowBest, value);
		}
		if (rowBest > limit) {
			return limit + 1;
		}
		before = previous;
		previous = current;
	}
	return Math.min(previous[b.length] ?? limit + 1, limit + 1);
}

/** Costs of a query word's match, best first. */
const NAME_WORD = 0;
const NAME_START = 1;
const NAME_INSIDE = 2;
const TEXT_START = 3;
/** A name word a letter off costs this plus the letters off. */
const NAME_FUZZY = 3;

/** What one query word costs against a record, or undefined for no match. */
function wordCost(
	word: string,
	nameWords: readonly string[],
	textWords: readonly string[]
): number | undefined {
	if (nameWords.includes(word)) {
		return NAME_WORD;
	}
	if (nameWords.some((name) => name.startsWith(word))) {
		return NAME_START;
	}
	const loose = word.length >= LOOSE_MIN;
	if (loose && nameWords.some((name) => name.includes(word))) {
		return NAME_INSIDE;
	}
	if (loose && textWords.some((text) => text.startsWith(word))) {
		return TEXT_START;
	}
	const budget = fuzzyBudget(word.length);
	let best = budget + 1;
	for (const name of nameWords) {
		best = Math.min(best, editDistance(word, name, budget));
	}
	return best <= budget ? NAME_FUZZY + best : undefined;
}

export interface SearchRank {
	/** 0 the whole name, 1 a name that starts with the query, then 2 plus the cost of the worst word. */
	tier: number;
	/** Costs of all the words, added up. */
	total: number;
}

/** How well a record matches the words of a query, or undefined if it does not. */
export function rankCandidate(
	queryWords: readonly string[],
	candidate: SearchCandidate
): SearchRank | undefined {
	if (queryWords.length === 0) {
		return;
	}
	const nameOnly = searchWords(candidate.name);
	const nameWords = candidate.variant
		? [...nameOnly, ...searchWords(candidate.variant)]
		: nameOnly;
	const textWords = searchWords(candidate.text);
	let worst = 0;
	let total = 0;
	for (const word of queryWords) {
		const cost = wordCost(word, nameWords, textWords);
		if (cost === undefined) {
			return;
		}
		worst = Math.max(worst, cost);
		total += cost;
	}
	const query = queryWords.join(" ");
	const name = nameWords.join(" ");
	if (name === query || nameOnly.join(" ") === query) {
		return { tier: 0, total };
	}
	if (name.startsWith(query)) {
		return { tier: 1, total };
	}
	return { tier: 2 + worst, total };
}

const plainOrder = (a: string, b: string): number => {
	if (a === b) {
		return 0;
	}
	return a < b ? -1 : 1;
};

const byNameThenVariant = (a: SearchCandidate, b: SearchCandidate): number =>
	a.name.localeCompare(b.name) ||
	(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
		numeric: true,
	}) ||
	plainOrder(a.name, b.name) ||
	plainOrder(a.key ?? "", b.key ?? "") ||
	plainOrder(a.text, b.text);

/** Steps between tiers of `searchScore`, above any total a query can add up to. */
const TIER_STEP = 1000;

/**
 * One number for how well a record matched, lower is better: records with
 * the same score matched equally well.
 */
export const searchScore = (rank: SearchRank): number =>
	rank.tier * TIER_STEP + rank.total;

/** The records a query finds, best match first, with their `searchScore`. */
export function rankSearchScored<T extends SearchCandidate>(
	query: string,
	candidates: readonly T[]
): { candidate: T; score: number }[] {
	const words = searchWords(query);
	const found: { candidate: T; rank: SearchRank }[] = [];
	for (const candidate of candidates) {
		const rank = rankCandidate(words, candidate);
		if (rank) {
			found.push({ candidate, rank });
		}
	}
	return found
		.sort(
			(a, b) =>
				a.rank.tier - b.rank.tier ||
				a.rank.total - b.rank.total ||
				byNameThenVariant(a.candidate, b.candidate)
		)
		.map(({ candidate, rank }) => ({ candidate, score: searchScore(rank) }));
}

/** The records a query finds, best match first. */
export const rankSearch = <T extends SearchCandidate>(
	query: string,
	candidates: readonly T[]
): T[] => rankSearchScored(query, candidates).map(({ candidate }) => candidate);
