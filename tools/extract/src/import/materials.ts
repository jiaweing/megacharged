import type {
	CreatureData,
	EntityRef,
	EventData,
	MaterialData,
} from "@mocodb/game-data/entity";

import { isCurrency, LOOT_PROFILES, RESOURCES } from "../art/wanted";
import { CHARACTERS } from "./characters";
import { lootRowDrops } from "./daily-jobs";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	refKey,
	rehash,
	statsFrom,
} from "./entity-factory";
import { type ExtractedData, str } from "./load";

/*
 * Materials: the resources.csv items of type Resource that creatures drop
 * and daily jobs ask for, such as the Soldier Mask a Plump Spirit drops.
 * The game calls them materials (TID_MAP_INFO_MATERIALS). Currencies such as
 * coins drop from every monster and are not materials.
 */

const RESOURCE_TYPE = "Resource";
const MATERIAL_STAT_COLUMNS = ["Rarity", "MaxStorageCount"] as const;
const DROPPING_KINDS = new Set(["boss", "event", "friendly", "monster"]);

export const materialRef = (key: string): EntityRef => ({
	key,
	kind: "material",
});

/** True when a resources.csv row is a material with an English name. */
function isMaterial(data: ExtractedData, key: string): boolean {
	const row = data.table(RESOURCES).row(key);
	return (
		str(row?.Type) === RESOURCE_TYPE &&
		!isCurrency(key, RESOURCE_TYPE) &&
		data.text(row?.TID) !== undefined
	);
}

/**
 * resources.csv keys of the materials a character's loot profile drops, in
 * its order. "NoDrop" rows (neither Guaranteed nor weighted) drop nothing.
 */
export function characterDrops(
	data: ExtractedData,
	character: string
): string[] {
	const profile = str(data.table(CHARACTERS).row(character)?.LootProfile);
	const keys: string[] = [];
	for (const row of data.optionalTable(LOOT_PROFILES).get(profile)?.rows ??
		[]) {
		const key = str(row.Resources);
		if (
			key &&
			lootRowDrops(row) &&
			!keys.includes(key) &&
			isMaterial(data, key)
		) {
			keys.push(key);
		}
	}
	return keys;
}

/** The characters of a creature record: an event's own, or every variant's. */
const charactersOf = (entity: DraftEntity): string[] =>
	entity.kind === "event"
		? [(entity.data as EventData).character]
		: (entity.data as CreatureData).variants.map((variant) => variant.character);

/**
 * Sets `data.drops` on every monster, boss, event and friendly record whose
 * characters drop materials, in character then loot profile order.
 */
export function addDrops(data: ExtractedData, entities: DraftEntity[]): void {
	for (const entity of entities) {
		if (!DROPPING_KINDS.has(entity.kind)) {
			continue;
		}
		const keys = [
			...new Set(
				charactersOf(entity).flatMap((character) =>
					characterDrops(data, character)
				)
			),
		];
		if (keys.length > 0) {
			(entity.data as CreatureData | EventData).drops = keys.map(materialRef);
			rehash(entity);
		}
	}
}

const dropsOf = (entity: DraftEntity): EntityRef[] =>
	DROPPING_KINDS.has(entity.kind)
		? ((entity.data as { drops?: EntityRef[] }).drops ?? [])
		: [];

/**
 * One record per material that a creature record drops or a released daily
 * job asks for (`jobKeys`, resources.csv keys). It is released when a
 * released creature drops it or a released job asks for it.
 */
export function buildMaterials(
	data: ExtractedData,
	entities: DraftEntity[],
	jobKeys: Set<string>
): DraftEntity[] {
	const droppers = new Map<string, DraftEntity[]>();
	for (const entity of entities) {
		for (const drop of dropsOf(entity)) {
			droppers.set(drop.key, [...(droppers.get(drop.key) ?? []), entity]);
		}
	}
	const keys = new Set([
		...droppers.keys(),
		...[...jobKeys].filter((key) => isMaterial(data, key)),
	]);
	const materials: DraftEntity[] = [];
	for (const key of [...keys].sort()) {
		const row = data.table(RESOURCES).row(key);
		const tid = str(row?.TID);
		const name = data.text(tid);
		if (!(row && tid && name)) {
			continue;
		}
		const by = (droppers.get(key) ?? []).sort(
			(a, b) =>
				Number(b.released) - Number(a.released) ||
				a.name.localeCompare(b.name) ||
				refKey(a).localeCompare(refKey(b))
		);
		const droppedBy = by.map((entity) => ({
			key: entity.key,
			kind: entity.kind,
		}));
		const release: Release = by.some((entity) => entity.released)
			? { released: true, rule: "dropped by a released creature" }
			: jobKeys.has(key)
				? { released: true, rule: "asked for by a released daily job" }
				: {
						released: false,
						rule: "hidden: dropped only by hidden creatures",
					};
		const materialData: MaterialData = { droppedBy };
		materials.push(
			draftEntity({
				data: materialData,
				gameVersion: data.manifest.gameVersion,
				key,
				kind: "material",
				name,
				nameKey: tid,
				refs: droppedBy,
				release,
				stats: statsFrom(row, "resources", MATERIAL_STAT_COLUMNS),
			})
		);
	}
	return materials;
}
