import type {
	CharacterVariant,
	CreatureData,
	EntityRef,
	EventData,
	SpawnSite,
	Stat,
} from "@mocodb/game-data/entity";

import type { SpawnRecord } from "./areas";
import { bestiaryText } from "./bestiary";
import {
	CHARACTERS,
	groupName,
	JOB_NAMED_HIDDEN_RULE,
	jobNamedGroup,
} from "./characters";
import {
	type DraftEntity,
	draftEntity,
	type Release,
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
		const id = `${refKey(record.area)}|${record.zone}|${record.encounter}|${record.randomEvent ?? false}`;
		const site: SpawnSite = sites.get(id) ?? {
			area: record.area,
			encounter: record.encounter,
			placements: 0,
			zone: record.zone,
		};
		if (record.randomEvent) {
			site.randomEvent = true;
		}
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

/**
 * Search words of a name without its dots and dashes, so "neco" finds
 * "ne.co" and "tacticat" finds "mo.co Tacti-cat".
 */
const PUNCTUATION = /[.\-'’]/g;
const plainName = (name: string): string => name.replace(PUNCTUATION, "");

/**
 * A creature is released when a released area, rift or dojo places it with
 * a zone, or else rolls it as a random map event (the Sniffers).
 */
function releaseOf(released: SpawnRecord[]): Release {
	if (released.some((record) => !record.randomEvent)) {
		return {
			released: true,
			rule: "spawned by a zone on a released area, rift or dojo map",
		};
	}
	if (released.length > 0) {
		return {
			released: true,
			rule: "a random event of a released area, rift or dojo (battle_scenes.RandomEvent1-6)",
		};
	}
	return { released: false, rule: "hidden: only spawned on unreleased maps" };
}

/** Monsters, bosses, map events and friendlies: every creature group that some map spawns. */
export function buildCreatures(
	data: ExtractedData,
	spawns: SpawnRecord[]
): DraftEntity[] {
	const entities: DraftEntity[] = [];
	for (const { ref, records } of groupSpawns(spawns).values()) {
		const released = records.filter((record) => record.areaReleased);
		// A friendly the game names only in a daily job (the Geckorin) waits
		// for that job: addDailyJobs releases it when a released area has it.
		const release: Release = jobNamedGroup(data, ref)
			? { released: false, rule: JOB_NAMED_HIDDEN_RULE }
			: releaseOf(released);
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
		const name = groupName(data, ref) ?? ref.key;
		const keywords = [
			...characters,
			...sites.map((site) => site.zone),
			plainName(name),
		];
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
		// Its usual character first: an Awakened Idol also stands as a statue,
		// which has an entry of its own.
		const bestiary = bestiaryText(data, [main, ...characters]);
		const creature: CreatureData = {
			...(bestiary?.scientificName
				? { scientificName: bestiary.scientificName }
				: {}),
			spawns: sites,
			variants,
		};
		if (bestiary?.scientificName) {
			keywords.push(bestiary.scientificName);
		}
		entities.push(
			draftEntity({
				data: creature,
				description: bestiary?.description,
				descriptionKey: bestiary?.descriptionKey,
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
