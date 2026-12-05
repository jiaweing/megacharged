import type {
	EnemyModifier,
	EnemyModifiers,
	EntityRef,
	RandomEvent,
	RiftDetails,
} from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { CHARACTERS, characterGroup } from "./characters";
import { refKey } from "./entity-factory";
import { type ExtractedData, num, str } from "./load";
import type { SpawnFound } from "./markers";

/** RandomEvent1 to RandomEvent6, each with its RandomEvent<N>Chance column. */
const RANDOM_EVENT_SLOTS = [1, 2, 3, 4, 5, 6] as const;
const ENEMY_SIZES = {
	boss: "Boss",
	large: "Large",
	small: "Small",
} as const satisfies Record<keyof EnemyModifiers, string>;

/** The object without its undefined fields, so stored data has no empty keys. */
const defined = <T extends object>(value: T): T =>
	Object.fromEntries(
		Object.entries(value).filter(([, inner]) => inner !== undefined)
	) as T;

const enemyModifier = (row: CsvRow, size: string): EnemyModifier =>
	defined({
		damageAndHealingIncreasePercent: num(
			row[`${size}EnemyDamageAndHealingIncreasePercent`]
		),
		healthIncreasePercent: num(row[`${size}EnemyHealthIncreasePercent`]),
		speedBoostPercent: num(row[`${size}EnemySpeedBoostPercent`]),
	});

const enemyModifiers = (row: CsvRow): EnemyModifiers => ({
	boss: enemyModifier(row, ENEMY_SIZES.boss),
	large: enemyModifier(row, ENEMY_SIZES.large),
	small: enemyModifier(row, ENEMY_SIZES.small),
});

/** English name of a character: the map event name first, then its own name. */
const characterName = (
	data: ExtractedData,
	character: string
): string | undefined => {
	const row = data.table(CHARACTERS).row(character);
	const text = data.text(row?.EventTID) ?? data.text(row?.TID);
	return text ? displayName(text) : undefined;
};

function randomEvents(
	data: ExtractedData,
	row: CsvRow,
	creatures: Set<string>
): RandomEvent[] {
	const events: RandomEvent[] = [];
	for (const slot of RANDOM_EVENT_SLOTS) {
		const character = str(row[`RandomEvent${slot}`]);
		if (!character) {
			continue;
		}
		const group = characterGroup(data, character);
		events.push(
			defined({
				chance: num(row[`RandomEvent${slot}Chance`]),
				character,
				name: characterName(data, character),
				ref: group && creatures.has(refKey(group)) ? group : undefined,
			})
		);
	}
	return events;
}

/** Distinct creature records of one kind among a map's spawns, in map order. */
const spawned = (
	spawns: SpawnFound[],
	kind: "boss" | "monster"
): EntityRef[] => [
	...new Map(
		spawns
			.filter((spawn) => spawn.group.kind === kind)
			.map((spawn) => [spawn.group.key, spawn.group])
	).values(),
];

/**
 * The battle details of one rift or dojo row, with the creatures its map
 * spawns. A random event links to its creature only when the build has a
 * record for it (`creatures`, by "kind:key"): a character that no map spawns
 * has no record, and the event keeps its name alone.
 */
export function riftDetails(
	data: ExtractedData,
	row: CsvRow,
	spawns: SpawnFound[],
	creatures: Set<string>
): RiftDetails {
	const details: RiftDetails = {
		bosses: spawned(spawns, "boss"),
		dungeonSet: num(row.DungeonSet),
		dungeonWinCondition: str(row.DungeonWinCondition),
		enemyModifiers: enemyModifiers(row),
		estimatedXpLevelReg: num(row.EstimatedXpLevelReg),
		gearScore: num(row.GearScore),
		monsters: spawned(spawns, "monster"),
		oneButtonDifficulty: num(row.oneButtonDifficulty),
		oneButtonRarity: num(row.oneButtonRarity),
		oneButtonRarityTier: num(row.oneButtonRarityTier),
		paragonSeason: num(row.ParagonSeason),
		playerCount: num(row.PlayerCount),
		randomEventLevel: num(row.RandomEventLevel),
		randomEvents: randomEvents(data, row, creatures),
		timeInSeconds: num(row.TimeInSeconds),
		visibleOnlyInMatchingSeason:
			row.VisibleOnlyInMatchingSeason === true ? true : undefined,
		xpLevelReg: num(row.XpLevelReg),
	};
	return defined(details);
}
