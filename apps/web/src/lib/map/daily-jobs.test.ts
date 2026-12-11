import { describe, expect, test } from "bun:test";
import type { DailyJobList, DailyJobPlace } from "@mocodb/game-data/daily-jobs";

import { storageKey } from "../local-store";
import {
	checkDay,
	checksOn,
	DAILY_CHECKS_NAME,
	DAILY_CHECKS_VERSION,
	dailyCheckId,
	NO_CHECKS,
	parseChecks,
	placeRewards,
	placesOnStage,
	readDailyJobs,
	rewardAmounts,
	rewardLabel,
	toggleCheck,
	untilReset,
} from "./daily-jobs";

const place = (slug: string, jobs = 1): DailyJobPlace => ({
	bags: [
		{
			id: "24/3",
			jobs: Array.from({ length: jobs }, (_, i) => ({
				key: `TID_JOB_${i}`,
				targets: [],
				text: `Job ${i}`,
			})),
			pick: 1,
			rewards: [],
		},
	],
	key: slug,
	name: slug,
	slug,
});

const list = (places: DailyJobPlace[]): DailyJobList => ({
	places,
	resetUtcHour: 9,
});

describe("reset timing", () => {
	test("counts down to the next 09:00 UTC", () => {
		expect(untilReset(new Date("2026-12-10T08:00:00Z"), 9)).toBe("1h 0m");
		expect(untilReset(new Date("2026-12-10T06:47:10Z"), 9)).toBe("2h 13m");
		expect(untilReset(new Date("2026-12-10T08:59:30Z"), 9)).toBe("1m");
	});

	test("a reset that just happened is a full day away", () => {
		expect(untilReset(new Date("2026-12-10T09:00:00Z"), 9)).toBe("24h 0m");
		expect(untilReset(new Date("2026-12-10T21:30:00Z"), 9)).toBe("11h 30m");
	});

	test("the game day starts at the reset hour", () => {
		const reset = { resetUtcHour: 9 };
		expect(checkDay(new Date("2026-12-10T08:59:59Z"), reset)).toBe(
			"2026-12-09"
		);
		expect(checkDay(new Date("2026-12-10T09:00:00Z"), reset)).toBe(
			"2026-12-10"
		);
		expect(checkDay(new Date("2026-12-11T02:00:00Z"), reset)).toBe(
			"2026-12-10"
		);
	});
});

describe("checkbox state", () => {
	const id = dailyCheckId("forest", "24/3:TID_JOB_0");

	test("lives under the versioned key", () => {
		expect(storageKey(DAILY_CHECKS_NAME, DAILY_CHECKS_VERSION)).toBe(
			"megacharged.daily-jobs.done.v1"
		);
	});

	test("ticks and unticks a job on the day", () => {
		const ticked = toggleCheck(NO_CHECKS, "2026-12-10", id);
		expect(ticked).toEqual({ day: "2026-12-10", done: [id] });
		expect(toggleCheck(ticked, "2026-12-10", id)).toEqual({
			day: "2026-12-10",
			done: [],
		});
	});

	test("ticks are cleared once the day turns over", () => {
		const ticked = toggleCheck(NO_CHECKS, "2026-12-09", id);
		expect(checksOn(ticked, "2026-12-09")).toEqual([id]);
		expect(checksOn(ticked, "2026-12-10")).toEqual([]);
		const other = dailyCheckId("forest", "24/3:TID_JOB_1");
		expect(toggleCheck(ticked, "2026-12-10", other)).toEqual({
			day: "2026-12-10",
			done: [other],
		});
	});

	test("reads back what it stored and drops anything else", () => {
		const ticked = toggleCheck(NO_CHECKS, "2026-12-10", id);
		expect(parseChecks(JSON.stringify(ticked))).toEqual(ticked);
		expect(parseChecks(null)).toEqual(NO_CHECKS);
		expect(parseChecks("not json")).toEqual(NO_CHECKS);
		expect(parseChecks('["a"]')).toEqual(NO_CHECKS);
		expect(parseChecks('{"day":"2026-12-10","done":["a",3]}')).toEqual({
			day: "2026-12-10",
			done: ["a"],
		});
	});
});

describe("places on a map", () => {
	const jobs = list([place("forest"), place("cave"), place("empty", 0)]);
	jobs.places[2] = { ...jobs.places[2], bags: [] } as DailyJobPlace;

	test("an area map shows its own area only", () => {
		expect(placesOnStage(jobs, { param: "forest" }).map((p) => p.slug)).toEqual(
			["forest"]
		);
		expect(placesOnStage(jobs, { param: "rift:forest" })).toEqual([]);
	});

	test("a story map shows each of its areas that has jobs", () => {
		const stage = {
			param: "campaign:story",
			places: [{ param: "cave" }, { param: "empty" }, { param: "town" }],
		} as Parameters<typeof placesOnStage>[1];
		expect(placesOnStage(jobs, stage).map((p) => p.slug)).toEqual(["cave"]);
	});

	test("an odd answer reads as no jobs", () => {
		expect(readDailyJobs(undefined)).toEqual({ places: [], resetUtcHour: 9 });
		expect(
			readDailyJobs({
				places: [{ bags: [], slug: "a" }, { nope: 1 }],
				resetUtcHour: 7,
			})
		).toEqual({ places: [{ bags: [], slug: "a" } as never], resetUtcHour: 7 });
	});
});

describe("rewards", () => {
	test("an older answer without items still groups the text lines", () => {
		const groups = placeRewards({
			bags: [
				{
					id: "1/1",
					jobs: [],
					pick: 1,
					rewards: [
						"3000 XP",
						"3 x Semi-Charged Dodge Upgrade Core",
						"1000 XP",
					],
				},
				{
					id: "1/2",
					jobs: [],
					pick: 1,
					rewards: ["10 x Semi-Charged Dodge Upgrade Core", "3000 XP"],
				},
			],
		});
		expect(groups.map((group) => [group.name, group.amounts])).toEqual([
			["XP", [1000, 3000]],
			["Semi-Charged Dodge Upgrade Core", [3, 10]],
		]);
	});

	test("chips write short amounts and labels write them out", () => {
		const xp = { amounts: [1000, 2000, 10_000], name: "XP", xp: true };
		expect(rewardAmounts(xp)).toBe("1K-10K");
		expect(rewardAmounts({ amounts: [2000], xp: true })).toBe("2K");
		expect(rewardLabel(xp)).toBe("1,000, 2,000 or 10,000 XP");
		const core = {
			amounts: [3, 10],
			name: "Semi-Charged Dodge Upgrade Core",
			xp: false,
		};
		expect(rewardAmounts(core)).toBe("×3/10");
		expect(rewardLabel(core)).toBe("3 or 10 x Semi-Charged Dodge Upgrade Core");
	});
});
