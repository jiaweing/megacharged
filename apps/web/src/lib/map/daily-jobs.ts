import {
	DAILY_RESET_UTC_HOUR,
	type DailyJob,
	type DailyJobList,
	type DailyJobPlace,
	type DailyJobReward,
	type DailyJobRewardGroup,
	type DailyJobSource,
	type DailyJobTarget,
	gameDay,
	groupRewards,
	nextGameReset,
	placeJobs,
	rewardLine,
} from "@mocodb/game-data/daily-jobs";

import type { Stage, StageMarker } from "./model";

/**
 * The daily jobs checklist: which jobs the reader is on today (their
 * monsters are the only pins on the map) and which are done, kept in the
 * browser under megacharged.daily-jobs.done.v1. Marks hold only for the game
 * day they were made on, so they are all gone once the jobs turn over
 * (GET /api/daily-jobs, `resetUtcHour`).
 */

export const DAILY_CHECKS_NAME = "daily-jobs.done";
export const DAILY_CHECKS_VERSION = 1;

export interface DailyChecks {
	/** The game day the marks were made on: "2026-12-10" (gameDay). */
	day: string;
	/** Jobs marked done: dailyCheckId of each. */
	done: string[];
	/** Jobs the reader is on: their monsters are the only pins on the map. */
	shown: string[];
}

/** One job's mark: none, on the map (a tick), or done (a dash). */
export type JobMark = "none" | "shown" | "done";

/** The marks of one game day. */
export type DayChecks = Pick<DailyChecks, "done" | "shown">;

export const NO_CHECKS: DailyChecks = { day: "", done: [], shown: [] };

const NO_DAY_CHECKS: DayChecks = { done: [], shown: [] };

/** A job's name in the checklist: its area and its id in that area. */
export const dailyCheckId = (placeSlug: string, jobId: string) =>
	`${placeSlug}|${jobId}`;

const strings = (value: unknown): string[] =>
	Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];

/** Saved marks, dropping anything that is not in the stored shape. */
export function parseChecks(text: string | null | undefined): DailyChecks {
	if (!text) {
		return NO_CHECKS;
	}
	try {
		const value: unknown = JSON.parse(text);
		if (!value || typeof value !== "object") {
			return NO_CHECKS;
		}
		const { day, done, shown } = value as Partial<DailyChecks>;
		if (typeof day !== "string" || !Array.isArray(done)) {
			return NO_CHECKS;
		}
		return { day, done: strings(done), shown: strings(shown) };
	} catch {
		return NO_CHECKS;
	}
}

/** The marks made on `day`: none once the day has turned over. */
export const checksOn = (checks: DailyChecks, day: string): DayChecks =>
	checks.day === day
		? { done: checks.done, shown: checks.shown }
		: NO_DAY_CHECKS;

/** A job's mark on `day`. */
export function markOf(checks: DayChecks, id: string): JobMark {
	if (checks.done.includes(id)) {
		return "done";
	}
	return checks.shown.includes(id) ? "shown" : "none";
}

/**
 * The next mark of a job on a click: none, then on the map, then done, then
 * none again. Marks of an earlier day are dropped.
 */
export function cycleCheck(
	checks: DailyChecks,
	day: string,
	id: string
): DailyChecks {
	const today = checksOn(checks, day);
	const mark = markOf(today, id);
	const done = today.done.filter((item) => item !== id);
	const shown = today.shown.filter((item) => item !== id);
	if (mark === "none") {
		shown.push(id);
	} else if (mark === "shown") {
		done.push(id);
	}
	return { day, done, shown };
}

/** Takes every job of `ids` off the map; done marks stay. */
export function clearShown(
	checks: DailyChecks,
	day: string,
	ids: readonly string[]
): DailyChecks {
	const today = checksOn(checks, day);
	return {
		day,
		done: today.done,
		shown: today.shown.filter((item) => !ids.includes(item)),
	};
}

/** Clears every mark of the jobs `ids`: off the map and not done. */
export function resetChecks(
	checks: DailyChecks,
	day: string,
	ids: readonly string[]
): DailyChecks {
	const today = checksOn(checks, day);
	return {
		day,
		done: today.done.filter((item) => !ids.includes(item)),
		shown: today.shown.filter((item) => !ids.includes(item)),
	};
}

/** The sources of a job's item, then the friendly it is for (the Geckorin). */
const targetRecords = (target: DailyJobTarget): DailyJobSource[] =>
	target.recipient ? [...target.sources, target.recipient] : target.sources;

/**
 * The map groups ("kind:key") of the monsters, bosses and events that drop a
 * job's items, and of the friendly an item is for (the Geckorin).
 */
export const jobGroups = (job: Pick<DailyJob, "targets">): string[] => [
	...new Set(
		job.targets.flatMap((target) =>
			targetRecords(target).flatMap((source) =>
				source.ref ? [`${source.ref.kind}:${source.ref.key}`] : []
			)
		)
	),
];

/** What one job asks the map to show: its area and the groups that drop its items. */
export interface JobPick {
	groups: string[];
	/** The area's slug (`DailyJobPlace.slug`). */
	place: string;
}

/** The area a marker is in: its own place on a story map, else the map's area. */
const placeOfMarker = (
	stage: Pick<Stage, "param" | "places">,
	marker: Pick<StageMarker, "p">
): string | undefined =>
	marker.p === undefined ? stage.param : stage.places?.[marker.p]?.param;

/** The markers of `picks`: a pick's groups, in the pick's own area. */
export function jobMarkers(
	stage: Pick<Stage, "markers" | "param" | "places">,
	picks: readonly JobPick[]
): StageMarker[] {
	return stage.markers.filter((marker) => {
		const place = placeOfMarker(stage, marker);
		return picks.some(
			(pick) => pick.place === place && pick.groups.includes(marker.g)
		);
	});
}

/** The jobs of `places` that are on the map (`shown`), as picks. */
export function shownPicks(
	places: readonly DailyJobPlace[],
	shown: readonly string[]
): JobPick[] {
	return places.flatMap((place) =>
		placeJobs(place)
			.filter(({ id }) => shown.includes(dailyCheckId(place.slug, id)))
			.map(({ job }) => ({ groups: jobGroups(job), place: place.slug }))
	);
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

/** A record as the daily jobs name it: its kind and its slug. */
export interface JobRecordRef {
	kind: string;
	slug: string;
}

/** An area with daily jobs, as a record shows it. */
export type JobArea = Pick<DailyJobPlace, "name" | "slug">;

/** The jobs of one area that ask for an item a monster, boss or event drops. */
export interface DropJobs {
	area: JobArea;
	/** What each job asks, as the quest journal writes it. */
	jobs: string[];
}

const sameRecord = (
	ref: JobRecordRef,
	other: { kind?: string; slug?: string } | undefined
) => other?.kind === ref.kind && other.slug === ref.slug;

/**
 * The daily jobs that ask for something `ref` drops, or bring an item to
 * `ref` (the Geckorin's berries), by area, in the answer's order. A job is
 * listed once however many of its items it drops.
 */
export function jobsDropping(
	list: Pick<DailyJobList, "places">,
	ref: JobRecordRef
): DropJobs[] {
	return jobsWhere(list, (target) =>
		targetRecords(target).some((source) =>
			sameRecord(ref, { kind: source.ref?.kind, slug: source.slug })
		)
	);
}

/** The areas whose daily jobs ask for the item `itemKey` (a material's resources row), with those jobs. */
export function jobsAsking(
	list: Pick<DailyJobList, "places">,
	itemKey: string
): DropJobs[] {
	return jobsWhere(list, (target) => target.key === itemKey);
}

function jobsWhere(
	list: Pick<DailyJobList, "places">,
	wanted: (target: DailyJobTarget) => boolean
): DropJobs[] {
	return list.places.flatMap((place) => {
		const jobs = placeJobs(place)
			.filter(({ job }) => job.targets.some(wanted))
			.map(({ job }) => job.text);
		const unique = [...new Set(jobs)];
		return unique.length > 0
			? [{ area: { name: place.name, slug: place.slug }, jobs: unique }]
			: [];
	});
}

/** One area whose daily jobs give an item, with every amount it comes in. */
export interface RewardArea {
	amounts: number[];
	area: JobArea;
}

/** The areas whose daily jobs give the record `ref` (an upgrade core) as a reward. */
export function areasRewarding(
	list: Pick<DailyJobList, "places">,
	ref: JobRecordRef
): RewardArea[] {
	return list.places.flatMap((place) => {
		const reward = placeRewards(place).find((group) =>
			sameRecord(ref, group.record)
		);
		return reward
			? [
					{
						amounts: reward.amounts,
						area: { name: place.name, slug: place.slug },
					},
				]
			: [];
	});
}

/** An area's daily jobs in short: how many there are and how many are offered a day. */
export interface AreaJobs {
	jobs: number;
	picks: number;
}

/** The daily jobs of the area `slug`, or undefined when it has none. */
export function areaJobs(
	list: Pick<DailyJobList, "places">,
	slug: string
): AreaJobs | undefined {
	const place = list.places.find((item) => item.slug === slug);
	const jobs = place ? placeJobs(place).length : 0;
	return place && jobs > 0
		? {
				jobs,
				picks: place.bags.reduce((sum, bag) => sum + bag.pick, 0),
			}
		: undefined;
}
