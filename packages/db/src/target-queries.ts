import type { EntityRef } from "@mocodb/game-data/entity";
import {
	TARGET_KINDS,
	type Target,
	type TargetKind,
	type TargetList,
	type TargetPlace,
} from "@mocodb/game-data/targets";

import { byNameAndVariant, resolveVersion } from "./game-queries";
import { GameEntityModel } from "./models/game.model";

/**
 * The score and time goals of released rifts and dojos, for /leaderboards
 * (GET /api/targets). Only released records are read, and a record without
 * `data.targets` (an import from before targets were read) is simply not a
 * place with targets.
 */

export interface TargetFilter {
	kind?: TargetKind;
	version?: string;
	/** Slug of a released world: places that play in it. */
	world?: string;
}

type World = EntityRef & { name: string; slug: string };

/** Released worlds of a version by key (battle_scenes.WorldType). */
async function releasedWorlds(
	gameVersion: string
): Promise<Map<string, World>> {
	const docs = await GameEntityModel.find(
		{ gameVersion, kind: "world", released: true },
		{ key: 1, name: 1, slug: 1 }
	).lean();
	return new Map(
		docs.map((doc) => [
			doc.key,
			{ key: doc.key, kind: "world", name: doc.name, slug: doc.slug },
		])
	);
}

interface PlaceData {
	targets?: Target[];
	timeInSeconds?: number;
	worldType?: string;
}

const kindOrder = (kind: TargetKind): number => TARGET_KINDS.indexOf(kind);

const byKindWorldName = (a: TargetPlace, b: TargetPlace): number =>
	kindOrder(a.kind) - kindOrder(b.kind) ||
	(a.world?.name ?? "").localeCompare(b.world?.name ?? "") ||
	byNameAndVariant(a, b);

/**
 * Released rifts and dojos with at least one target. Undefined when the
 * world filter names no released world; no places when no version is live.
 */
export async function listTargets(
	filter: TargetFilter = {}
): Promise<TargetList | undefined> {
	const gameVersion = await resolveVersion(filter.version);
	if (!gameVersion) {
		return { places: [] };
	}
	const worlds = await releasedWorlds(gameVersion);
	const world = filter.world
		? [...worlds.values()].find((item) => item.slug === filter.world)
		: undefined;
	if (filter.world && !world) {
		return;
	}
	const docs = await GameEntityModel.find(
		{
			"data.targets.0": { $exists: true },
			gameVersion,
			kind: filter.kind ?? { $in: [...TARGET_KINDS] },
			released: true,
			...(world ? { "data.worldType": world.key } : {}),
		},
		{
			"data.targets": 1,
			"data.timeInSeconds": 1,
			"data.worldType": 1,
			key: 1,
			kind: 1,
			name: 1,
			slug: 1,
			variant: 1,
		}
	).lean();
	const places = docs.map((doc): TargetPlace => {
		const data = (doc.data ?? {}) as PlaceData;
		const placeWorld = data.worldType ? worlds.get(data.worldType) : undefined;
		return {
			key: doc.key,
			kind: doc.kind as TargetKind,
			name: doc.name,
			slug: doc.slug,
			targets: data.targets ?? [],
			...(data.timeInSeconds === undefined
				? {}
				: { timeLimit: data.timeInSeconds }),
			...(doc.variant ? { variant: doc.variant } : {}),
			...(placeWorld ? { world: placeWorld } : {}),
		};
	});
	return { gameVersion, places: places.sort(byKindWorldName) };
}
