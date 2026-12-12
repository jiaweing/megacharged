import type {
	EnemyModifier,
	EnemyModifiers,
	EntityRef,
	RandomEvent,
	RiftDetails,
} from "@mocodb/game-data/entity";

import type { CsvRow } from "../csv";
import { characterGroup, characterLink, friendlyGroup } from "./characters";
import { defined } from "./entity-factory";
import { type ExtractedData, num, str } from "./load";
import type { SpawnFound } from "./markers";

/** RandomEvent1 to RandomEvent6, each with its RandomEvent<N>Chance column. */
const RANDOM_EVENT_SLOTS = [1, 2, 3, 4, 5, 6] as const;
const ENEMY_SIZES = {
	boss: "Boss",
	large: "Large",
	small: "Small",
} as const satisfies Record<keyof EnemyModifiers, string>;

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
		events.push(
			defined({
				...characterLink(data, character, creatures),
				chance: num(row[`RandomEvent${slot}Chance`]),
			})
		);
	}
	return events;
}

/**
 * The random map events a scene rolls (RandomEvent1 to RandomEvent6 of its
 * battle_scenes.csv row, areas included): one spawn per creature record of
 * each event character, its event and, for a friendly that starts it (the
 * mo.co Sniffer of "SO MANY SNIFFERS!"), the friendly as well. A slot whose
 * chance is 0 never rolls and is left out.
 */
export function randomEventSpawns(
	data: ExtractedData,
	row: CsvRow
): SpawnFound[] {
	const spawns: SpawnFound[] = [];
	for (const slot of RANDOM_EVENT_SLOTS) {
		const character = str(row[`RandomEvent${slot}`]);
		// Only a slot with a chance above 0 is proven to roll in the game.
		if (!character || !((num(row[`RandomEvent${slot}Chance`]) ?? 0) > 0)) {
			continue;
		}
		const groups = [
			characterGroup(data, character),
			friendlyGroup(data, character),
		].filter((group): group is EntityRef => group !== undefined);
		const seen = new Set<string>();
		for (const group of groups) {
			const id = `${group.kind}:${group.key}`;
			if (seen.has(id)) {
				continue;
			}
			seen.add(id);
			spawns.push({
				character,
				encounter: false,
				group,
				randomEvent: true,
				unplaced: true,
				zone: "",
			});
		}
	}
	return spawns;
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
