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
 * link; GET /api/daily-jobs adds the record's `slug`.
 */
export interface DailyJobSource extends CharacterLink {
	slug?: string;
}

/** One thing a job asks for: an amount of a quest item that monsters drop. */
export interface DailyJobTarget {
	amount: number;
	/** The resources.csv row of the item. */
	key: string;
	/** English name of the item (resources.TID), else its key. */
	name: string;
	/**
	 * The released monster, boss and event records whose loot profile drops
	 * the item (characters.LootProfile, loot_profiles.Resources), once each.
	 * Empty when no released record drops it (a gathered item).
	 */
	sources: DailyJobSource[];
}

/** One job of a pool. */
export interface DailyJob {
	/** Name text key of the job (its `journalMsg`), unique in the area. */
	key: string;
	/** What the job asks, as the quest journal writes it: "Collect 20 Snoutter Brow". */
	text: string;
	targets: DailyJobTarget[];
}

/** One pool: each day `pick` of its jobs are offered. */
export interface DailyJobBag {
	/** "24/3": the script and step of the area's map that holds the pool. */
	id: string;
	jobs: DailyJob[];
	/** How many jobs of the pool are offered each day (`dailyJobCount`). */
	pick: number;
	/** The pool's rewards as the game lists them, one line each ("3000 XP"). */
	rewards: string[];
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
): Date =>
	new Date(gameDayStart(now, resetUtcHour).getTime() + DAY_MS);

/** Name of the game day `now` falls in, as the UTC date it starts on: "2026-12-10". */
export const gameDay = (
	now: Date,
	resetUtcHour = DAILY_RESET_UTC_HOUR
): string => gameDayStart(now, resetUtcHour).toISOString().slice(0, 10);

/** A job's id within an area: its pool and its key, "24/3:TID_x". */
export const dailyJobId = (bag: Pick<DailyJobBag, "id">, job: Pick<DailyJob, "key">) =>
	`${bag.id}:${job.key}`;

/** Every job of a place, with its id. */
export const placeJobs = (
	place: Pick<DailyJobPlace, "bags">
): { bag: DailyJobBag; id: string; job: DailyJob }[] =>
	place.bags.flatMap((bag) =>
		bag.jobs.map((job) => ({ bag, id: dailyJobId(bag, job), job }))
	);
