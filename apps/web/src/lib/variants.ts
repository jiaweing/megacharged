import type { Stat } from "@mocodb/game-data/entity";

/** The game's own names of one creature's variants, like "BeetleVault" and "BeetleVaultElite". */
interface VariantLike {
	character: string;
	stats: Stat[];
}

const commonPrefix = (names: string[]): string => {
	if (names.length === 0) {
		return "";
	}
	let prefix = names[0] ?? "";
	for (const name of names) {
		while (!name.startsWith(prefix)) {
			prefix = prefix.slice(0, -1);
		}
	}
	return prefix;
};

const LOWER_THEN_UPPER = /([a-z])([A-Z0-9])/g;
const DIGIT_THEN_LETTER = /([0-9])([A-Za-z])/g;
const LOWER = /[a-z]/;
const WORLD_CODE = /^W\d+_/;
const SHOUTED = /^[A-Z]{2,}$/;

/**
 * "W00_ANOMALY_RESEARCH_Researcher" reads "Anomaly Research Researcher": the
 * world code goes, underscores become spaces and shouted words calm down.
 */
const readableName = (name: string): string =>
	spaceWords(
		name
			.replace(WORLD_CODE, "")
			.split("_")
			.filter(Boolean)
			.map((word) =>
				SHOUTED.test(word) ? word.charAt(0) + word.slice(1).toLowerCase() : word
			)
			.join(" ")
	);

/** "BeetleVaultElite" reads "Beetle Vault Elite": game ids run words together. */
export const spaceWords = (text: string): string =>
	text
		.replace(LOWER_THEN_UPPER, "$1 $2")
		.replace(DIGIT_THEN_LETTER, "$1 $2")
		.trim();

/**
 * A short readable tag for each variant: what its game name adds to the name
 * they share. "BeetleVaultElite" next to "BeetleVault" is "Elite"; the plain
 * one is "Standard". When the names share nothing, the whole name is spaced
 * out instead, so a raw run-together name never reaches the page.
 */
export function variantTags(variants: VariantLike[]): Map<string, string> {
	const names = variants.map((v) => v.character);
	let prefix = commonPrefix(names);
	// Cut back to a word start, so "Bell" and "Bells" do not leave "s".
	while (prefix && names.some((n) => LOWER.test(n.charAt(prefix.length)))) {
		prefix = prefix.slice(0, -1);
	}
	const tags = new Map<string, string>();
	for (const name of names) {
		const rest = prefix.length >= 3 ? name.slice(prefix.length) : name;
		tags.set(name, rest ? readableName(rest) : "Standard");
	}
	return tags;
}

/** True when every variant has the same stats with the same values. */
export function sameStats(variants: VariantLike[]): boolean {
	const key = (v: VariantLike) =>
		JSON.stringify(
			[...v.stats]
				.map((s) => [s.label, s.value])
				.sort((a, b) => String(a[0]).localeCompare(String(b[0])))
		);
	const [first] = variants;
	return first ? variants.every((v) => key(v) === key(first)) : true;
}
