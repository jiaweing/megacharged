import {
	DAILY_RESET_UTC_HOUR,
	type DailyJobList,
	type DailyJobPlace,
	type DailyJobReward,
	type DailyJobRewardGroup,
	gameDay,
	groupRewards,
	nextGameReset,
	rewardLine,
} from "@mocodb/game-data/daily-jobs";

import type { Stage } from "./model";

/**
 * The daily jobs checklist beside the map: which jobs the reader ticked off
 * today, kept in the browser under megacharged.daily-jobs.done.v1. A tick
 * holds only for the game day it was made on, so every tick is gone once the
 * jobs turn over (GET /api/daily-jobs, `resetUtcHour`).
 */

export const DAILY_CHECKS_NAME = "daily-jobs.done";
export const DAILY_CHECKS_VERSION = 1;

export interface DailyChecks {
	/** The game day the ticks were made on: "2026-12-10" (gameDay). */
	day: string;
	/** Ticked jobs: dailyCheckId of each. */
	done: string[];
}

export const NO_CHECKS: DailyChecks = { day: "", done: [] };

/** A job's name in the checklist: its area and its id in that area. */
export const dailyCheckId = (placeSlug: string, jobId: string) =>
	`${placeSlug}|${jobId}`;

/** Saved ticks, dropping anything that is not in the stored shape. */
export function parseChecks(text: string | null | undefined): DailyChecks {
	if (!text) {
		return NO_CHECKS;
	}
	try {
		const value: unknown = JSON.parse(text);
		if (!value || typeof value !== "object") {
			return NO_CHECKS;
		}
		const { day, done } = value as Partial<DailyChecks>;
		if (typeof day !== "string" || !Array.isArray(done)) {
			return NO_CHECKS;
		}
		return {
			day,
			done: done.filter((item): item is string => typeof item === "string"),
		};
	} catch {
		return NO_CHECKS;
	}
}

/** The jobs ticked on `day`: none once the day has turned over. */
export const checksOn = (checks: DailyChecks, day: string): string[] =>
	checks.day === day ? checks.done : [];

/** Ticks or unticks a job on `day`; ticks of an earlier day are dropped. */
export function toggleCheck(
	checks: DailyChecks,
	day: string,
	id: string
): DailyChecks {
	const done = checksOn(checks, day);
	return {
		day,
		done: done.includes(id)
			? done.filter((item) => item !== id)
			: [...done, id],
	};
}

const MINUTE_MS = 60_000;

/** Time left until the jobs turn over, as "5h 12m" (at least "1m"). */
export function untilReset(
	now: Date,
	resetUtcHour = DAILY_RESET_UTC_HOUR
): string {
	const left = nextGameReset(now, resetUtcHour).getTime() - now.getTime();
	const minutes = Math.max(1, Math.ceil(left / MINUTE_MS));
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

/** The game day `now` falls in, for the API's reset hour. */
export const checkDay = (now: Date, list: Pick<DailyJobList, "resetUtcHour">) =>
	gameDay(now, list.resetUtcHour);

/** Areas of the answer shown on this map: its own area, or every area of a story map. */
export function placesOnStage(
	list: DailyJobList,
	stage: Pick<Stage, "param" | "places">
): DailyJobPlace[] {
	const here = new Set(
		stage.places ? stage.places.map((place) => place.param) : [stage.param]
	);
	return list.places.filter(
		(place) => here.has(place.slug) && place.bags.length > 0
	);
}

/**
 * A place's rewards, one entry per item. Uses the API's items with icons;
 * an older API answer without them gives the same items from the text lines.
 */
export const placeRewards = (
	place: Pick<DailyJobPlace, "bags">
): DailyJobRewardGroup[] =>
	groupRewards(
		place.bags.flatMap(
			(bag): DailyJobReward[] =>
				bag.rewardItems ?? bag.rewards.map((line) => rewardLine(line))
		)
	);

const whole = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact" });

/** "a, b or c" */
const either = (words: string[]): string =>
	words.length > 1
		? `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`
		: (words[0] ?? "");

/** Amounts on the chip: "×5", "×3/10", and for XP "2K" or "1K-10K". */
export function rewardAmounts(
	reward: Pick<DailyJobRewardGroup, "amounts" | "xp">
): string {
	const { amounts } = reward;
	if (reward.xp) {
		const low = compact.format(amounts[0] ?? 0);
		const high = compact.format(amounts.at(-1) ?? 0);
		return low === high ? low : `${low}-${high}`;
	}
	return `×${amounts.join("/")}`;
}

/** Full words for the tooltip and screen readers: "3 or 10 x Charged Dodge Upgrade Core". */
export function rewardLabel(
	reward: Pick<DailyJobRewardGroup, "amounts" | "name" | "xp">
): string {
	const amounts = either(reward.amounts.map((amount) => whole.format(amount)));
	return reward.xp ? `${amounts} XP` : `${amounts} x ${reward.name}`;
}

/** GET /api/daily-jobs as the checklist reads it; anything else reads as no jobs. */
export function readDailyJobs(body: unknown): DailyJobList {
	const value = (body ?? {}) as Partial<DailyJobList>;
	const resetUtcHour =
		typeof value.resetUtcHour === "number" &&
		value.resetUtcHour >= 0 &&
		value.resetUtcHour < 24
			? value.resetUtcHour
			: DAILY_RESET_UTC_HOUR;
	return {
		...(typeof value.gameVersion === "string"
			? { gameVersion: value.gameVersion }
			: {}),
		places: Array.isArray(value.places)
			? value.places.filter(
					(place): place is DailyJobPlace =>
						typeof place?.slug === "string" && Array.isArray(place.bags)
				)
			: [],
		resetUtcHour,
	};
}
