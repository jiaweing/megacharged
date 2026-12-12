import { CHARACTERS } from "./characters";
import { type ExtractedData, str } from "./load";
import { ACHIEVEMENTS } from "./targets";

/** A creature's entry in the game's bestiary (achievements.csv). */
export interface BestiaryText {
	/** The entry's SillyDescription, as the bestiary shows it. */
	description: string;
	descriptionKey: string;
	/** Its ScientificName, such as "spiritus plenus". */
	scientificName?: string;
}

/** The game writes this where a bestiary text is left blank. */
const EMPTY_TEXT = "<EMPTY>";

const entriesByData = new WeakMap<ExtractedData, Map<string, BestiaryText>>();

/** For each BestiaryEntryCondition, the text of its first row that has one. */
function bestiaryEntries(data: ExtractedData): Map<string, BestiaryText> {
	let entries = entriesByData.get(data);
	if (entries) {
		return entries;
	}
	entries = new Map();
	for (const entry of data.optionalTable(ACHIEVEMENTS).entries) {
		const row = entry.rows[0] ?? {};
		const condition = str(row.BestiaryEntryCondition);
		const descriptionKey = str(row.SillyDescription);
		const description = data.text(descriptionKey);
		const scientificName = data.text(row.ScientificName);
		if (
			!(condition && descriptionKey && description) ||
			description.trim() === EMPTY_TEXT
		) {
			continue;
		}
		if (!entries.has(condition)) {
			entries.set(condition, {
				description,
				descriptionKey,
				scientificName:
					scientificName?.trim() === EMPTY_TEXT ? undefined : scientificName,
			});
		}
	}
	entriesByData.set(data, entries);
	return entries;
}

/**
 * The bestiary text of a creature: the entry of the first of its characters
 * (characters.BestiaryEntry) that the bestiary describes. Undefined when the
 * bestiary has no words on it.
 */
export function bestiaryText(
	data: ExtractedData,
	characters: string[]
): BestiaryText | undefined {
	const entries = bestiaryEntries(data);
	for (const character of characters) {
		const entry = str(data.table(CHARACTERS).row(character)?.BestiaryEntry);
		const found = entry ? entries.get(entry) : undefined;
		if (found) {
			return found;
		}
	}
}
