/* Weapon mastery events and game ids for the target and scene name tests. */

/** A row of a table at a fixed index, as a game id points at it. */
export const at = <T extends { rows: Record<string, unknown>[] }>(
	index: number,
	item: T
): T => ({
	...item,
	rows: item.rows.map((row) => ({ ...row, _instanceId: index })),
});

/**
 * A "MASTERY - WEAPON DOJO" event of one battle kit id over battle_scenes ids,
 * its dungeons named by `levels` in English when given.
 */
export const masteryEvent = (
	battleKit: string,
	maps: string[],
	levels: string[] = []
) => ({
	name: "MASTERY - WEAPON DOJO - S1 - HAMMER",
	parameters: {
		battleKit,
		dungeons: maps.map((map, index) => ({
			__id: index,
			map,
			...(levels[index]
				? { nameTxt: [{ LanguageCode: "EN", Text: levels[index] }] }
				: {}),
		})),
		nameTid: "TID_HAMMER",
	},
	type: "DUNGEON_PACK_EVENT",
});
