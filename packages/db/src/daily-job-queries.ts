import {
	DAILY_RESET_UTC_HOUR,
	type DailyJobBag,
	type DailyJobList,
	type DailyJobPlace,
	type DailyJobSource,
} from "@mocodb/game-data/daily-jobs";
import type { EntityRef } from "@mocodb/game-data/entity";

import { resolveVersion } from "./game-queries";
import { GameEntityModel } from "./models/game.model";

/**
 * The daily job pools of the released campaign areas, for the campaign map
 * checklist (GET /api/daily-jobs). Only released area records are read; an
 * area without `data.dailyJobs` (a map with no pools, or an import from
 * before they were read) is not listed. Each source gets the slug of its
 * released record, so the page can open it.
 */

interface PlaceData {
	campaign?: EntityRef;
	dailyJobs?: DailyJobBag[];
}

const refId = (ref: { key: string; kind: string }): string =>
	`${ref.kind}:${ref.key}`;

/** Slugs of the released records the pools' sources link to, by "kind:key". */
async function sourceSlugs(
	gameVersion: string,
	bags: DailyJobBag[]
): Promise<Map<string, string>> {
	const refs = new Map<string, EntityRef>();
	for (const bag of bags) {
		for (const job of bag.jobs) {
			for (const target of job.targets) {
				for (const source of target.sources) {
					if (source.ref) {
						refs.set(refId(source.ref), source.ref);
					}
				}
			}
		}
	}
	if (refs.size === 0) {
		return new Map();
	}
	const docs = await GameEntityModel.find(
		{
			$or: [...refs.values()].map(({ key, kind }) => ({ key, kind })),
			gameVersion,
			released: true,
		},
		{ key: 1, kind: 1, slug: 1 }
	).lean();
	return new Map(
		docs.map((doc) => [refId({ key: doc.key, kind: doc.kind }), doc.slug])
	);
}

/** The bags with each source's slug; a source without a released record is left out. */
const withSlugs = (
	bags: DailyJobBag[],
	slugs: Map<string, string>
): DailyJobBag[] =>
	bags.map((bag) => ({
		...bag,
		jobs: bag.jobs.map((job) => ({
			...job,
			targets: job.targets.map((target) => ({
				...target,
				sources: target.sources.flatMap((source): DailyJobSource[] => {
					const slug = source.ref ? slugs.get(refId(source.ref)) : undefined;
					return slug ? [{ ...source, slug }] : [];
				}),
			})),
		})),
	}));

/** Released areas with daily jobs, in key order (the game's map order). */
export async function listDailyJobs(
	version?: string
): Promise<DailyJobList> {
	const gameVersion = await resolveVersion(version);
	if (!gameVersion) {
		return { places: [], resetUtcHour: DAILY_RESET_UTC_HOUR };
	}
	const docs = await GameEntityModel.find(
		{
			"data.dailyJobs.0": { $exists: true },
			gameVersion,
			kind: "area",
			released: true,
		},
		{
			"data.campaign": 1,
			"data.dailyJobs": 1,
			key: 1,
			name: 1,
			slug: 1,
			variant: 1,
		}
	)
		.sort({ key: 1 })
		.lean();
	const slugs = await sourceSlugs(
		gameVersion,
		docs.flatMap((doc) => (doc.data as PlaceData | undefined)?.dailyJobs ?? [])
	);
	const places = docs.map((doc): DailyJobPlace => {
		const data = (doc.data ?? {}) as PlaceData;
		return {
			bags: withSlugs(data.dailyJobs ?? [], slugs),
			key: doc.key,
			name: doc.name,
			slug: doc.slug,
			...(data.campaign ? { campaign: data.campaign } : {}),
			...(doc.variant ? { variant: doc.variant } : {}),
		};
	});
	return { gameVersion, places, resetUtcHour: DAILY_RESET_UTC_HOUR };
}
