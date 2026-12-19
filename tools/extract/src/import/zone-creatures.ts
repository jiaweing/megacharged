import type { CsvRow } from "../csv";
import { ZONES } from "./characters";
import { type ExtractedData, str } from "./load";

/**
 * zones.csv columns of one creature row of a zone. The other columns (spawn
 * timer, blocking, patrol) the game writes on a zone's first row, and a later
 * row that leaves one empty shares the first row's value.
 */
const CREATURE_ROW_COLUMNS = new Set([
	"CharacterName",
	"EliteChance",
	"Level",
	"MegaEliteChance",
	"NPC",
	"NPCWeight",
]);

/** One creature a zone can spawn, with its own zones.csv row. */
export interface ZoneCreature {
	character: string;
	/**
	 * The creature's row, with the zone's shared columns of the first row
	 * where it leaves them empty.
	 */
	row: CsvRow;
}

/**
 * Every creature a zone of zones.csv can spawn, one per row with an NPC, in
 * row order. A zone of Overgrown Ruins (W01_OA2_DragonlingBossEasyTop) has
 * three rows, Juggler, Smasher and Heavy Boomer, on one spot; the later rows
 * carry only their own NPC, Level, EliteChance and NPCWeight.
 */
export function zoneCreatures(
	data: ExtractedData,
	zone: string | undefined
): ZoneCreature[] {
	const rows = data.table(ZONES).rows(zone);
	const [first] = rows;
	const creatures: ZoneCreature[] = [];
	for (const row of rows) {
		const character = str(row.NPC);
		if (!character) {
			continue;
		}
		if (row === first || !first) {
			creatures.push({ character, row });
			continue;
		}
		const merged: CsvRow = {};
		for (const [column, value] of Object.entries(first)) {
			if (!CREATURE_ROW_COLUMNS.has(column)) {
				merged[column] = value;
			}
		}
		for (const [column, value] of Object.entries(row)) {
			if (value !== "") {
				merged[column] = value;
			}
		}
		creatures.push({ character, row: merged });
	}
	return creatures;
}
