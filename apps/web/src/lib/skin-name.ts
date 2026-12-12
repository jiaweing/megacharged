/**
 * The game names a weapon skin "<line> – <finish>" ("Armored Slugger –
 * Cerulean"), or just "<line>" when the line has one look, and the importer
 * names a golden copy "<name> (Golden)". A card shows the line as the name
 * and the finish and "Golden" under it, so the skins of one line, cut to two
 * lines of a card, still read apart.
 */

const FINISH = /\s[–-]\s/;
const GOLDEN = /\s*\(Golden\)$/;

export interface SkinNameParts {
	finish?: string;
	golden: boolean;
	line: string;
}

export function skinNameParts(name: string): SkinNameParts {
	const golden = GOLDEN.test(name);
	const plain = name.replace(GOLDEN, "").trim();
	const cut = FINISH.exec(plain);
	if (!cut || cut.index === 0) {
		return { golden, line: plain };
	}
	const finish = plain.slice(cut.index + cut[0].length).trim();
	const line = plain.slice(0, cut.index).trim();
	return finish ? { finish, golden, line } : { golden, line };
}

/** The finish and "Golden" as one label, or undefined when neither is set. */
export function skinLabel(parts: SkinNameParts): string | undefined {
	const words = [parts.finish, parts.golden ? "Golden" : undefined].filter(
		(word): word is string => word !== undefined
	);
	return words.length > 0 ? words.join(", ") : undefined;
}
