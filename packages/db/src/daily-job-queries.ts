import {
	type ArtFileSets,
	artShortcuts,
	type StoredArtImage,
	type UiArtGroup,
	uiArtItem,
} from "@mocodb/game-data/art";
import {
	DAILY_RESET_UTC_HOUR,
	type DailyJobBag,
	type DailyJobList,
	type DailyJobPlace,
	type DailyJobReward,
	type DailyJobSource,
	rewardLine,
} from "@mocodb/game-data/daily-jobs";
import type { EntityRef } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { resolveVersion } from "./game-queries";
import { GameEntityModel, UiArtModel } from "./models/game.model";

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

/** Kinds a reward line can name: gear and upgrade cores have pages and icons. */
const REWARD_KINDS: EntityKind[] = [
	"upgradeCore",
	"weapon",
	"gadget",
	"passive",
];
const CURRENCY_ICON_SIZE = "128";

type RewardArt = Pick<DailyJobReward, "iconUrl" | "record">;

/**
 * Icon and record of every item the pools' reward lines name, by name: the
 * released gear or upgrade core record of that name, else the game's own
 * currency icon whose label is that name ("Xp" for XP).
 */
async function rewardArt(
	gameVersion: string,
	bags: DailyJobBag[]
): Promise<Map<string, RewardArt>> {
	const names = new Set(
		bags.flatMap((bag) => bag.rewards.map((line) => rewardLine(line).name))
	);
	const art = new Map<string, RewardArt>();
	if (names.size === 0) {
		return art;
	}
	const [records, currencies] = await Promise.all([
		GameEntityModel.find(
			{
				gameVersion,
				kind: { $in: REWARD_KINDS },
				name: { $in: [...names] },
				released: true,
			},
			{ "art.icon.files": 1, key: 1, kind: 1, name: 1, slug: 1 }
		).lean(),
		UiArtModel.find({ gameVersion, group: "currency" }).lean(),
	]);
	for (const currency of currencies) {
		const name = [...names].find(
			(item) => item.toLowerCase() === currency.label.toLowerCase()
		);
		const iconUrl = uiArtItem(
			currency.name,
			currency.group as UiArtGroup,
			currency.label,
			currency.art as StoredArtImage
		).urls[CURRENCY_ICON_SIZE];
		if (name && iconUrl) {
			art.set(name, { iconUrl });
		}
	}
	for (const doc of records) {
		const kind = doc.kind as EntityKind;
		const { iconUrl } = artShortcuts(
			kind,
			doc.slug,
			(doc.art ?? undefined) as ArtFileSets | undefined
		);
		art.set(doc.name, {
			...(iconUrl ? { iconUrl } : {}),
			record: { key: doc.key, kind, slug: doc.slug },
		});
	}
	return art;
}

/** The bags with each reward line as an item with its icon and record. */
const withRewardItems = (
	bags: DailyJobBag[],
	art: Map<string, RewardArt>
): DailyJobBag[] =>
	bags.map((bag) => ({
		...bag,
		rewardItems: bag.rewards.map((line): DailyJobReward => {
			const reward = rewardLine(line);
			return { ...reward, ...art.get(reward.name) };
		}),
	}));

/** Released areas with daily jobs, in key order (the game's map order). */
export async function listDailyJobs(version?: string): Promise<DailyJobList> {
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
	const allBags = docs.flatMap(
		(doc) => (doc.data as PlaceData | undefined)?.dailyJobs ?? []
	);
	const [slugs, art] = await Promise.all([
		sourceSlugs(gameVersion, allBags),
		rewardArt(gameVersion, allBags),
	]);
	const places = docs.map((doc): DailyJobPlace => {
		const data = (doc.data ?? {}) as PlaceData;
		return {
			bags: withRewardItems(withSlugs(data.dailyJobs ?? [], slugs), art),
			key: doc.key,
			name: doc.name,
			slug: doc.slug,
			...(data.campaign ? { campaign: data.campaign } : {}),
			...(doc.variant ? { variant: doc.variant } : {}),
		};
	});
	return { gameVersion, places, resetUtcHour: DAILY_RESET_UTC_HOUR };
}
