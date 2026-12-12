import { describe, expect, test } from "bun:test";
import type { DailyJobList, DailyJobPlace } from "@mocodb/game-data/daily-jobs";

import { storageKey } from "../local-store";
import {
	areaJobs,
	areasRewarding,
	checkDay,
	checksOn,
	clearShown,
	cycleCheck,
	DAILY_CHECKS_NAME,
	DAILY_CHECKS_VERSION,
	dailyCheckId,
	jobGroups,
	jobMarkers,
	jobsDropping,
	markOf,
	NO_CHECKS,
	parseChecks,
	placeRewards,
	placesOnStage,
	readDailyJobs,
	resetChecks,
	rewardAmounts,
	rewardLabel,
	shownPicks,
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

	test("a click goes none, on the map, done, none", () => {
		const day = "2026-12-10";
		const shown = cycleCheck(NO_CHECKS, day, id);
		expect(shown).toEqual({ day, done: [], shown: [id] });
		expect(markOf(checksOn(shown, day), id)).toBe("shown");
		const done = cycleCheck(shown, day, id);
		expect(done).toEqual({ day, done: [id], shown: [] });
		expect(markOf(checksOn(done, day), id)).toBe("done");
		const none = cycleCheck(done, day, id);
		expect(none).toEqual({ day, done: [], shown: [] });
		expect(markOf(checksOn(none, day), id)).toBe("none");
	});

	test("marks are cleared once the day turns over", () => {
		const marked = cycleCheck(NO_CHECKS, "2026-12-09", id);
		expect(checksOn(marked, "2026-12-09")).toEqual({ done: [], shown: [id] });
		expect(checksOn(marked, "2026-12-10")).toEqual({ done: [], shown: [] });
		const other = dailyCheckId("forest", "24/3:TID_JOB_1");
		expect(cycleCheck(marked, "2026-12-10", other)).toEqual({
			day: "2026-12-10",
			done: [],
			shown: [other],
		});
	});

	test("clearing the map keeps done marks; a reset clears both, only for the jobs named", () => {
		const day = "2026-12-10";
		const other = dailyCheckId("cave", "24/3:TID_JOB_0");
		const marks = { day, done: [id], shown: [other, "forest|x"] };
		expect(clearShown(marks, day, [other])).toEqual({
			day,
			done: [id],
			shown: ["forest|x"],
		});
		expect(resetChecks(marks, day, [id, "forest|x"])).toEqual({
			day,
			done: [],
			shown: [other],
		});
	});

	test("reads back what it stored and drops anything else", () => {
		const marked = cycleCheck(NO_CHECKS, "2026-12-10", id);
		expect(parseChecks(JSON.stringify(marked))).toEqual(marked);
		expect(parseChecks(null)).toEqual(NO_CHECKS);
		expect(parseChecks("not json")).toEqual(NO_CHECKS);
		expect(parseChecks('["a"]')).toEqual(NO_CHECKS);
		// Ticks saved before the map marks read as done.
		expect(parseChecks('{"day":"2026-12-10","done":["a",3]}')).toEqual({
			day: "2026-12-10",
			done: ["a"],
			shown: [],
		});
	});
});

describe("jobs on the map", () => {
	const job = (sources: [string, string][]) => ({
		targets: [
			{
				amount: 5,
				key: "Item",
				name: "Item",
				sources: sources.map(([kind, key]) => ({
					character: key,
					ref: { key, kind: kind as "monster" },
				})),
			},
		],
	});
	const marker = (id: string, g: string, p?: number) =>
		({ cat: "monster", f: 0, g, id, label: id, p, x: 0, y: 0 }) as never;

	test("a job names the groups that drop its items, once each", () => {
		expect(
			jobGroups(
				job([
					["monster", "TID_A"],
					["boss", "TID_B"],
					["monster", "TID_A"],
				])
			)
		).toEqual(["monster:TID_A", "boss:TID_B"]);
	});

	test("only a picked job's groups show, in that job's own area", () => {
		const story = {
			markers: [
				marker("1", "monster:TID_A", 0),
				marker("2", "monster:TID_A", 1),
				marker("3", "boss:TID_B", 1),
				marker("4", "monster:TID_C", 0),
			],
			param: "campaign:story",
			places: [{ param: "forest" }, { param: "cave" }],
		} as unknown as Parameters<typeof jobMarkers>[0];
		const picks = [{ groups: ["monster:TID_A", "boss:TID_B"], place: "cave" }];
		expect(jobMarkers(story, picks).map((m) => m.id)).toEqual(["2", "3"]);
		const area = {
			markers: [marker("1", "monster:TID_A"), marker("2", "monster:TID_C")],
			param: "cave",
		} as unknown as Parameters<typeof jobMarkers>[0];
		expect(jobMarkers(area, picks).map((m) => m.id)).toEqual(["1"]);
	});

	test("the picks are the jobs marked for the map", () => {
		const cave: DailyJobPlace = {
			...place("cave", 2),
			bags: [
				{
					id: "24/3",
					jobs: [
						{ key: "TID_JOB_0", text: "Job 0", ...job([["monster", "TID_A"]]) },
						{ key: "TID_JOB_1", text: "Job 1", ...job([["boss", "TID_B"]]) },
					],
					pick: 1,
					rewards: [],
				},
			],
		};
		expect(
			shownPicks([cave], [dailyCheckId("cave", "24/3:TID_JOB_1")])
		).toEqual([{ groups: ["boss:TID_B"], place: "cave" }]);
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

describe("jobs a record is part of", () => {
	const drop = (slug: string, kind = "monster") => ({
		character: slug,
		name: slug,
		ref: { key: slug.toUpperCase(), kind: kind as "monster" },
		slug,
	});
	const temple: DailyJobPlace = {
		bags: [
			{
				id: "24/3",
				jobs: [
					{
						key: "TID_A",
						targets: [
							{
								amount: 20,
								key: "brow",
								name: "Brow",
								sources: [drop("snoutter")],
							},
							{
								amount: 5,
								key: "fang",
								name: "Fang",
								sources: [drop("snoutter")],
							},
						],
						text: "Collect 20 Brow",
					},
					{
						key: "TID_B",
						targets: [
							{
								amount: 1,
								key: "scale",
								name: "Scale",
								sources: [drop("big-red", "boss")],
							},
						],
						text: "Collect 1 Scale",
					},
				],
				pick: 2,
				rewardItems: [
					{
						amount: 1,
						name: "Dodge Core",
						record: { key: "DODGE", kind: "upgradeCore", slug: "dodge-core" },
						text: "1 x Dodge Core",
						xp: false,
					},
					{
						amount: 3,
						name: "Dodge Core",
						record: { key: "DODGE", kind: "upgradeCore", slug: "dodge-core" },
						text: "3 x Dodge Core",
						xp: false,
					},
					{
						amount: 5,
						name: "Merch Credits",
						text: "5 x Merch Credits",
						xp: false,
					},
				],
				rewards: [],
			},
			{
				id: "24/4",
				jobs: [{ key: "TID_C", targets: [], text: "Gather 3 Herbs" }],
				pick: 1,
				rewards: [],
			},
		],
		key: "temple",
		name: "Temple's Edge",
		slug: "temples-edge",
	};
	const jobs = list([temple, place("cave", 2)]);

	test("lists the jobs that ask for what a creature drops, once each", () => {
		expect(jobsDropping(jobs, { kind: "monster", slug: "snoutter" })).toEqual([
			{
				area: { name: "Temple's Edge", slug: "temples-edge" },
				jobs: ["Collect 20 Brow"],
			},
		]);
	});

	test("matches the kind as well as the slug", () => {
		expect(jobsDropping(jobs, { kind: "boss", slug: "big-red" })).toHaveLength(
			1
		);
		expect(jobsDropping(jobs, { kind: "monster", slug: "big-red" })).toEqual(
			[]
		);
	});

	test("the friendly a job's item is for lists the job and shows on the map", () => {
		const feed = {
			key: "TID_FEED",
			targets: [
				{
					amount: 5,
					key: "Cargo_Berry",
					name: "Berry",
					recipient: {
						character: "DragonlingNpcDeliver_Berry",
						name: "Geckorin",
						ref: { key: "TID_GECKO", kind: "friendly" as const },
						slug: "geckorin",
					},
					sources: [],
				},
			],
			text: "Feed the Geckorin 5 Berry",
		};
		const gardens: DailyJobPlace = {
			bags: [{ id: "3/1", jobs: [feed], pick: 2, rewards: [] }],
			key: "gardens",
			name: "Sanctum Gardens",
			slug: "sanctum-gardens",
		};
		expect(
			jobsDropping(list([gardens]), { kind: "friendly", slug: "geckorin" })
		).toEqual([
			{
				area: { name: "Sanctum Gardens", slug: "sanctum-gardens" },
				jobs: ["Feed the Geckorin 5 Berry"],
			},
		]);
		expect(jobGroups(feed)).toEqual(["friendly:TID_GECKO"]);
	});

	test("finds the areas that give an upgrade core, with every amount", () => {
		expect(
			areasRewarding(jobs, { kind: "upgradeCore", slug: "dodge-core" })
		).toEqual([
			{
				amounts: [1, 3],
				area: { name: "Temple's Edge", slug: "temples-edge" },
			},
		]);
		expect(
			areasRewarding(jobs, { kind: "upgradeCore", slug: "other" })
		).toEqual([]);
	});

	test("sums an area's jobs and daily picks", () => {
		expect(areaJobs(jobs, "temples-edge")).toEqual({ jobs: 3, picks: 3 });
		expect(areaJobs(jobs, "cave")).toEqual({ jobs: 2, picks: 1 });
		expect(areaJobs(list([place("empty", 0)]), "empty")).toBeUndefined();
		expect(areaJobs(jobs, "nowhere")).toBeUndefined();
	});
});
