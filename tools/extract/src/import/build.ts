import { buildAreas } from "./areas";
import { buildCreatures } from "./creatures";
import { type DraftEntity, refKey } from "./entity-factory";
import { buildGear } from "./gear";
import type { ExtractedData } from "./load";
import { buildQuestlines } from "./quests";

export interface ImportBuild {
	entities: DraftEntity[];
	images: Map<string, Uint8Array>;
}

/** Turns one extracted game version into entities with their release decision. */
export function buildImport(data: ExtractedData): ImportBuild {
	const areas = buildAreas(data);
	const releasedAreas = new Set(
		areas.entities
			.filter(
				(entity) =>
					(entity.kind === "area" || entity.kind === "rift") && entity.released
			)
			.map((entity) => refKey(entity))
	);
	const entities = [
		...areas.entities,
		...buildCreatures(data, areas.spawns),
		...buildGear(data),
		...buildQuestlines(data, releasedAreas),
	];
	const seen = new Set<string>();
	const slugs = new Set<string>();
	for (const entity of entities) {
		const id = refKey(entity);
		if (seen.has(id)) {
			throw new Error(`duplicate entity ${id}`);
		}
		seen.add(id);
		let { slug } = entity;
		for (let n = 2; slugs.has(`${entity.kind}/${slug}`); n += 1) {
			slug = `${entity.slug}-${n}`;
		}
		slugs.add(`${entity.kind}/${slug}`);
		entity.slug = slug;
	}
	return { entities, images: areas.images };
}
