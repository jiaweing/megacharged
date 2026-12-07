import type { Fact } from "./model";

/**
 * The card fact sheets of one stage, each kept once: markers with the same
 * facts point at one sheet by index (StageMarker.f), so a map with many
 * spawns of one monster sends its facts once.
 */
export interface FactSheets {
	/** Index of `facts` in `sheets`, adding it on first sight. */
	sheetOf: (facts: Fact[]) => number;
	/** The sheets in index order (Stage.facts). */
	sheets: Fact[][];
}

export function factSheets(): FactSheets {
	const sheets: Fact[][] = [];
	const indexOf = new Map<string, number>();
	const sheetOf = (facts: Fact[]): number => {
		const id = JSON.stringify(facts);
		let index = indexOf.get(id);
		if (index === undefined) {
			index = sheets.push(facts) - 1;
			indexOf.set(id, index);
		}
		return index;
	};
	return { sheetOf, sheets };
}
