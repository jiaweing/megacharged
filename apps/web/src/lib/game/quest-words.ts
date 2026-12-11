/**
 * The words of a questline step as a player reads them. The game data
 * writes counts as "20 x Spirit Bat" and XP without separators, and its
 * meet and talk objectives carry script names ("Meet generic
 * interactionpoint findjax", "talk") that the step's own text already says
 * in plain words.
 */

const numbers = new Intl.NumberFormat("en");

const COUNT = /^(\d+) x (.+)$/;
const XP = /^(\d+) XP$/;
/** Objectives the step's text already says: meeting someone, a talk, an unlock. */
const SCRIPT_ONLY = /^(meet\b.*|talk|unlock)$/i;

/** "5 x Merch Credits" as "5 Merch Credits", "10000 XP" as "10,000 XP". */
export function questWords(text: string): string {
	const trimmed = text.trim();
	const count = COUNT.exec(trimmed);
	if (count) {
		return `${numbers.format(Number(count[1]))} ${count[2]}`;
	}
	const xp = XP.exec(trimmed);
	if (xp) {
		return `${numbers.format(Number(xp[1]))} XP`;
	}
	return trimmed;
}

/**
 * The objectives worth a line under the step's text: in plain words, without
 * the script-only ones and without one the text already says
 * ("Collect 20 Spirit Bat" over "20 x Spirit Bat").
 */
export function stepObjectives(
	stepText: string,
	objectives: readonly string[] = []
): string[] {
	const said = stepText.toLowerCase();
	const shown: string[] = [];
	for (const objective of objectives) {
		const words = questWords(objective);
		if (
			words === "" ||
			SCRIPT_ONLY.test(words) ||
			said.includes(words.toLowerCase()) ||
			shown.includes(words)
		) {
			continue;
		}
		shown.push(words);
	}
	return shown;
}
