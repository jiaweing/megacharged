import type {
	CharacterVariant,
	CreatureData,
	EntityRef,
	EventData,
	SpawnSite,
	Stat,
} from "@mocodb/game-data/entity";

import type { SpawnRecord } from "./areas";
import { CHARACTERS } from "./characters";
import {
	type DraftEntity,
	draftEntity,
	refKey,
	statsFrom,
} from "./entity-factory";
import { type ExtractedData, str } from "./load";

const CHARACTER_STAT_COLUMNS = [
	"Health",
	"MovementSpeed",
	"AggroRadius",
	"Stage2HealthPercent",
	"Stage3HealthPercent",
	"ImmuneToStun",
	"DynamicHealth",
] as const;

const SKILL_STAT_COLUMNS = ["Damage", "CooldownMs", "AttackRange"] as const;

export const GEAR = "csv_logic/gear";
export const SKILLS = "csv_logic/skills";

/** Stats of a character, plus the damage numbers of its weapon skill. */
function variantStats(data: ExtractedData, character: string): Stat[] {
	const row = data.table(CHARACTERS).row(character);
	const stats = statsFrom(row, "characters", CHARACTER_STAT_COLUMNS);
	const weapon = data.table(GEAR).row(str(row?.Weapon));
	const skill = data.table(SKILLS).row(str(weapon?.Skill));
	for (const stat of statsFrom(skill, "skills", SKILL_STAT_COLUMNS)) {
		stats.push({ ...stat, label: `Weapon ${stat.label.toLowerCase()}` });
	}
	return stats;
}

interface Group {
	records: SpawnRecord[];
	ref: EntityRef;
}

function groupSpawns(spawns: SpawnRecord[]): Map<string, Group> {
	const groups = new Map<string, Group>();
	for (const spawn of spawns) {
		const id = refKey(spawn.group);
		const group = groups.get(id) ?? { records: [], ref: spawn.group };
		group.records.push(spawn);
		groups.set(id, group);
	}
	return groups;
}

function spawnSites(records: SpawnRecord[]): SpawnSite[] {
	const sites = new Map<string, SpawnSite>();
	for (const record of records) {
		const id = `${refKey(record.area)}|${record.zone}|${record.encounter}`;
		const site = sites.get(id) ?? {
			area: record.area,
			encounter: record.encounter,
			placements: 0,
			zone: record.zone,
		};
		// A key swatch keeps the site listed but is no place on the map.
		site.placements += record.unplaced ? 0 : 1;
		sites.set(id, site);
	}
	return [...sites.values()];
}

const mostCommon = (values: string[]): string | undefined => {
	const counts = new Map<string, number>();
	for (const value of values) {
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return [...counts.entries()].sort(
		(a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
	)[0]?.[0];
};

/** Monsters, bosses and map events: every creature group that some map spawns. */
export function buildCreatures(
	data: ExtractedData,
	spawns: SpawnRecord[]
): DraftEntity[] {
	const entities: DraftEntity[] = [];
	for (const { ref, records } of groupSpawns(spawns).values()) {
		const released = records.filter((record) => record.areaReleased);
		const release =
			released.length > 0
				? {
						released: true,
						rule: "spawned by a zone on a released area, rift or dojo map",
					}
				: { released: false, rule: "hidden: only spawned on unreleased maps" };
		const shown = released.length > 0 ? released : records;
		const characters = [
			...new Set(shown.map((record) => record.character)),
		].sort();
		const main =
			mostCommon(shown.map((record) => record.character)) ??
			characters[0] ??
			"";
		const sites = spawnSites(shown);
		const areaRefs = [
			...new Map(sites.map((site) => [refKey(site.area), site.area])).values(),
		];
		const keywords = [...characters, ...sites.map((site) => site.zone)];
		const name = data.text(ref.key) ?? ref.key;
		if (ref.kind === "event") {
			const eventData: EventData = { character: main, spawns: sites };
			entities.push(
				draftEntity({
					data: eventData,
					gameVersion: data.manifest.gameVersion,
					key: ref.key,
					keywords,
					kind: "event",
					name,
					nameKey: ref.key,
					refs: areaRefs,
					release,
					stats: variantStats(data, main),
				})
			);
			continue;
		}
		const variants: CharacterVariant[] = characters.map((character) => ({
			character,
			characterType:
				str(data.table(CHARACTERS).row(character)?.CharacterType) ?? "",
			stats: variantStats(data, character),
		}));
		const creature: CreatureData = { spawns: sites, variants };
		entities.push(
			draftEntity({
				data: creature,
				gameVersion: data.manifest.gameVersion,
				key: ref.key,
				keywords,
				kind: ref.kind,
				name,
				nameKey: ref.key,
				refs: areaRefs,
				release,
				stats: variantStats(data, main),
			})
		);
	}
	return entities;
}
