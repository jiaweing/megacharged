import { buildAreas } from "./areas";
import { buildCreatures } from "./creatures";
import { addDailyJobs, jobItemKeys } from "./daily-jobs";
import { type DraftEntity, refKey } from "./entity-factory";
import { buildGear } from "./gear";
import { holdNewRecords } from "./hold";
import type { ExtractedData } from "./load";
import { addDrops, buildMaterials } from "./materials";
import { buildQuestlines } from "./quests";
import { buildStoryQuests } from "./story-quests";
import { buildWeaponSkins } from "./weapon-skins";

export interface ImportBuild {
	entities: DraftEntity[];
	images: Map<string, Uint8Array>;
}

/**
 * Gives every record a slug that is unique within its kind. Released records
 * choose first, so a hidden record never takes the clean slug of a shown one.
 */
function assignSlugs(entities: DraftEntity[]): void {
	const taken = new Set<string>();
	const shownFirst = [
		...entities.filter((entity) => entity.released),
		...entities.filter((entity) => !entity.released),
	];
	for (const entity of shownFirst) {
		let { slug } = entity;
		for (let n = 2; taken.has(`${entity.kind}/${slug}`); n += 1) {
			slug = `${entity.slug}-${n}`;
		}
		taken.add(`${entity.kind}/${slug}`);
		entity.slug = slug;
	}
}

export interface BuildOptions {
	/**
	 * Hold mode: "kind:key" of every record in the live version. A released
	 * record that is not in it stays hidden unless the allowlist releases it.
	 */
	holdAgainst?: Set<string>;
}

/** Turns one extracted game version into entities with their release decision. */
export function buildImport(
	data: ExtractedData,
	options: BuildOptions = {}
): ImportBuild {
	const areas = buildAreas(data);
	const entities = [
		...areas.entities,
		...buildCreatures(data, areas.spawns),
		...buildGear(data),
	];
	entities.push(...buildWeaponSkins(data, entities));
	addDailyJobs(data, entities);
	addDrops(data, entities);
	entities.push(...buildMaterials(data, entities, jobItemKeys(entities)));
	entities.push(...buildQuestlines(data, entities));
	entities.push(...buildStoryQuests(data, entities));
	const seen = new Set<string>();
	for (const entity of entities) {
		const id = refKey(entity);
		if (seen.has(id)) {
			throw new Error(`duplicate entity ${id}`);
		}
		seen.add(id);
	}
	if (options.holdAgainst) {
		holdNewRecords(entities, options.holdAgainst);
	}
	assignSlugs(entities);
	return { entities, images: areas.images };
}
