import { lineageId } from "@mocodb/game-data/kinds";

import { buildAreas } from "./areas";
import { buildCosmeticExtras } from "./cosmetic-extras";
import { buildCosmetics } from "./cosmetic-items";
import { buildCreatures } from "./creatures";
import { addDailyJobs, jobItemKeys } from "./daily-jobs";
import { type DraftEntity, refKey } from "./entity-factory";
import { buildGear } from "./gear";
import { holdNewRecords, keepHeldRecords } from "./hold";
import { buildLandmarks } from "./landmarks";
import type { ExtractedData } from "./load";
import { addDrops, buildMaterials } from "./materials";
import { buildMutations } from "./mutations";
import { buildQuestlines } from "./quests";
import { buildStoryQuests } from "./story-quests";
import { buildWeaponSkins } from "./weapon-skins";

export interface ImportBuild {
	entities: DraftEntity[];
	images: Map<string, Uint8Array>;
}

/** A slug a record had in the live version, by lineage id. */
export interface KeptSlug {
	kind: string;
	released: boolean;
	slug: string;
}

const byKindAndKey = (a: DraftEntity, b: DraftEntity): number => {
	const left = `${a.kind}\u0000${a.key}`;
	const right = `${b.kind}\u0000${b.key}`;
	if (left === right) {
		return 0;
	}
	return left < right ? -1 : 1;
};

/**
 * Gives every record a slug that is unique within its kind, the same for
 * the same records whatever order the game's tables list them in:
 * 1. a released record keeps the slug it was released under in the live
 *    version, so its page and every link to it stay where they were;
 * 2. the other released records take their own slug, or its first free
 *    numbered copy, in key order;
 * 3. hidden records come last, keeping a slug they had when it is free, so
 *    a hidden record never takes the clean slug of a shown one.
 */
export function assignSlugs(
	entities: DraftEntity[],
	keep: ReadonlyMap<string, KeptSlug> = new Map()
): void {
	const taken = new Set<string>();
	const ordered = [...entities].sort(byKindAndKey);
	const kept = (entity: DraftEntity, releasedOnly: boolean) => {
		const old = keep.get(lineageId(entity));
		if (!old || old.kind !== entity.kind || (releasedOnly && !old.released)) {
			return;
		}
		return taken.has(`${entity.kind}/${old.slug}`) ? undefined : old.slug;
	};
	const place = (entity: DraftEntity, slug: string) => {
		taken.add(`${entity.kind}/${slug}`);
		entity.slug = slug;
	};
	const fresh = (entity: DraftEntity) => {
		let { slug } = entity;
		for (let n = 2; taken.has(`${entity.kind}/${slug}`); n += 1) {
			slug = `${entity.slug}-${n}`;
		}
		place(entity, slug);
	};
	const released = ordered.filter((entity) => entity.released);
	const hidden = ordered.filter((entity) => !entity.released);
	const unplaced: DraftEntity[] = [];
	for (const entity of released) {
		const slug = kept(entity, true);
		if (slug) {
			place(entity, slug);
		} else {
			unplaced.push(entity);
		}
	}
	for (const entity of unplaced) {
		fresh(entity);
	}
	for (const entity of hidden) {
		const slug = kept(entity, false);
		if (slug) {
			place(entity, slug);
		} else {
			fresh(entity);
		}
	}
}

export interface BuildOptions {
	/**
	 * Hold mode: lineage id of every record the live version shows. A released
	 * record that is not in it stays hidden unless the allowlist releases it.
	 */
	holdAgainst?: ReadonlySet<string>;
	/** Lineage ids the live version holds back; they stay held in any mode. */
	keepHeld?: ReadonlySet<string>;
	/** The live version's slugs by lineage id, so records keep their addresses. */
	keepSlugs?: ReadonlyMap<string, KeptSlug>;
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
	entities.push(...buildCosmetics(data));
	entities.push(...buildCosmeticExtras(data));
	entities.push(...buildMutations(data, entities));
	entities.push(...buildLandmarks(data, entities));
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
	if (options.keepHeld) {
		keepHeldRecords(entities, options.keepHeld);
	}
	if (options.holdAgainst) {
		holdNewRecords(entities, options.holdAgainst);
	}
	assignSlugs(entities, options.keepSlugs);
	return { entities, images: areas.images };
}
