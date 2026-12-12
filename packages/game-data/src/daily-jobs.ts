import type { CharacterLink, EntityRef } from "./entity";

/**
 * The daily jobs of the campaign areas: the pools a quest giver draws the
 * day's jobs from. They come from the area's own map scripts (a "questBag"
 * step: `dailyJobCount` jobs a day out of `jobs`, no weights), so they are
 * fields of the area record (`data.dailyJobs`). Where each value comes from is
 * in tools/extract/API.md, "Daily jobs".
 */

/**
 * A monster, boss or event that drops a job's item. The import stores the
 * link; GET /api/daily-jobs adds the record's `slug`. A character of a kind
 * the site keeps no records of (the friendly Plump Spirits) has only its
 * `name`, no `ref`.
 */
export interface DailyJobSource extends CharacterLink {
	/**
	 * Picture of the record: its 3D still, else its icon. GET /api/daily-jobs
	 * adds it; the import stores none.
	 */
	imageUrl?: string;
	slug?: string;
}

/** One thing a job asks for: an amount of a quest item that monsters drop. */
export interface DailyJobTarget {
	amount: number;
	/**
	 * The item's game icon (resources.IconAsset). GET /api/daily-jobs adds it
	 * from the "item" UI art of the import; the import stores none.
	 */
	iconUrl?: string;
	/** The resources.csv row of the item. */
	key: string;
	/** English name of the item (resources.TID), else its key. */
	name: string;
	/**
	 * The friendly the job's text says the item is for: the Geckorin of
	 * "Feed the Geckorin 5 Berry", whom the game names only in that text
	 * (JOB_NAMED_FRIENDLIES in tools/extract). GET /api/daily-jobs adds its
	 * `slug` and picture, and leaves it out when its record is not released.
	 */
	recipient?: DailyJobSource;
	/**
	 * The released monster, boss and event records whose loot profile drops
	 * the item (characters.LootProfile, loot_profiles.Resources of a
	 * Guaranteed or weighted row), once each, and by name the characters
	 * without a record kind that drop it. Empty when nobody drops it (a
	 * gathered item).
	 */
	sources: DailyJobSource[];
}

/** One job of a pool. */
export interface DailyJob {
	/** Name text key of the job (its `journalMsg`), unique in the area. */
	key: string;
	targets: DailyJobTarget[];
	/** What the job asks, as the quest journal writes it: "Collect 20 Snoutter Brow". */
	text: string;
}

/**
 * Name of the UI art (group "item") that holds the icon of a job's item, by
 * its resources.csv key.
 */
export const itemArtName = (key: string): string => `item-${key.toLowerCase()}`;

/** One pool: each day `pick` of its jobs are offered. */
export interface DailyJobBag {
	/** "24/3": the script and step of the area's map that holds the pool. */
	id: string;
	jobs: DailyJob[];
	/** How many jobs of the pool are offered each day (`dailyJobCount`). */
	pick: number;
	/**
	 * The same rewards as items with their game icons. GET /api/daily-jobs adds
	 * them; the import stores only `rewards`.
	 */
	rewardItems?: DailyJobReward[];
	/**
	 * The pool's rewards as the game lists them, one line each ("3000 XP"):
	 * `dailyJobCount` lines a day for a week, so most lines repeat.
	 */
	rewards: string[];
}

/** One reward line of a pool as GET /api/daily-jobs resolves it. */
export interface DailyJobReward {
	/** 3000 for "3000 XP", 5 for "5 x Merch Credits". */
	amount: number;
	/** Path of the item's game icon on the API, when it has one. */
	iconUrl?: string;
	/** "XP", "Merch Credits", "Charged Dodge Upgrade Core". */
	name: string;
	/** The released record of the item (an upgrade core), when it has one. */
	record?: EntityRef & { slug: string };
	/** The line as the game lists it. */
	text: string;
	xp: boolean;
}

const XP_LINE = /^(\d+) XP$/;
const ITEM_LINE = /^(\d+) x (.+)$/;

/** Amount and name of a reward line; a line without an amount is one of it. */
export function rewardLine(
	line: string
): Pick<DailyJobReward, "amount" | "name" | "text" | "xp"> {
	const xp = XP_LINE.exec(line);
	if (xp) {
		return { amount: Number(xp[1]), name: "XP", text: line, xp: true };
	}
	const item = ITEM_LINE.exec(line);
	if (item) {
		return {
			amount: Number(item[1]),
			name: item[2] ?? line,
			text: line,
			xp: false,
		};
	}
	return { amount: 1, name: line, text: line, xp: false };
}

/** Every amount one item comes in, smallest first. */
export interface DailyJobRewardGroup
	extends Omit<DailyJobReward, "amount" | "text"> {
	amounts: number[];
}

const rewardOrder = (group: DailyJobRewardGroup): number => {
	if (group.xp) {
		return 0;
	}
	return group.record ? 2 : 1;
};

/**
 * The rewards of a place, one entry per item with each amount it comes in:
 * XP first, then other currencies, then items with a page, by name.
 */
export function groupRewards(rewards: DailyJobReward[]): DailyJobRewardGroup[] {
	const groups = new Map<string, DailyJobRewardGroup>();
	for (const reward of rewards) {
		const group = groups.get(reward.name);
		if (group) {
			if (!group.amounts.includes(reward.amount)) {
				group.amounts.push(reward.amount);
			}
			group.iconUrl ??= reward.iconUrl;
			group.record ??= reward.record;
			continue;
		}
		groups.set(reward.name, {
			amounts: [reward.amount],
			name: reward.name,
			xp: reward.xp,
			...(reward.iconUrl ? { iconUrl: reward.iconUrl } : {}),
			...(reward.record ? { record: reward.record } : {}),
		});
	}
	return [...groups.values()]
		.map((group) => ({
			...group,
			amounts: group.amounts.sort((a, b) => a - b),
		}))
		.sort(
			(a, b) => rewardOrder(a) - rewardOrder(b) || a.name.localeCompare(b.name)
		);
}

/** One area with daily jobs in GET /api/daily-jobs. Released records only. */
export interface DailyJobPlace {
	bags: DailyJobBag[];
	campaign?: EntityRef;
	key: string;
	name: string;
	slug: string;
	variant?: string;
}

/** GET /api/daily-jobs */
export interface DailyJobList {
	/** The game version the pools come from; absent when no version is live. */
	gameVersion?: string;
	places: DailyJobPlace[];
	/** Hour of the day (UTC) the jobs turn over: DAILY_RESET_UTC_HOUR. */
	resetUtcHour: number;
}

/**
 * The hour (UTC) a new game day starts. The game files set no reset time for
 * daily jobs; the game's own daily events (events/debug_chronos_events.json,
 * such as "PORTAL - MERITS - DAILIES - RIFT", 24 hours from 09:00:00Z) turn
 * over at 09:00 UTC, and so do most of its event start and end times.
 */
export const DAILY_RESET_UTC_HOUR = 9;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Start of the game day `now` falls in: the last reset at or before it. */
export function gameDayStart(
	now: Date,
	resetUtcHour = DAILY_RESET_UTC_HOUR
): Date {
	const shifted = now.getTime() - resetUtcHour * HOUR_MS;
	const day = Math.floor(shifted / DAY_MS) * DAY_MS;
	return new Date(day + resetUtcHour * HOUR_MS);
}

/** The next reset after `now`. */
export const nextGameReset = (
	now: Date,
	resetUtcHour = DAILY_RESET_UTC_HOUR
): Date => new Date(gameDayStart(now, resetUtcHour).getTime() + DAY_MS);

/** Name of the game day `now` falls in, as the UTC date it starts on: "2026-12-10". */
export const gameDay = (
	now: Date,
	resetUtcHour = DAILY_RESET_UTC_HOUR
): string => gameDayStart(now, resetUtcHour).toISOString().slice(0, 10);

/** A job's id within an area: its pool and its key, "24/3:TID_x". */
export const dailyJobId = (
	bag: Pick<DailyJobBag, "id">,
	job: Pick<DailyJob, "key">
) => `${bag.id}:${job.key}`;

/** Every job of a place, with its id. */
export const placeJobs = (
	place: Pick<DailyJobPlace, "bags">
): { bag: DailyJobBag; id: string; job: DailyJob }[] =>
	place.bags.flatMap((bag) =>
		bag.jobs.map((job) => ({ bag, id: dailyJobId(bag, job), job }))
	);
