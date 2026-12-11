import { expect, test } from "bun:test";

import {
	DAILY_RESET_UTC_HOUR,
	type DailyJobBag,
	dailyJobId,
	gameDay,
	gameDayStart,
	groupRewards,
	nextGameReset,
	placeJobs,
	rewardLine,
} from "../src/daily-jobs";
import { diffFields } from "../src/field-diff";

const at = (iso: string) => new Date(iso);

test("the game day turns over at 09:00 UTC", () => {
	expect(DAILY_RESET_UTC_HOUR).toBe(9);
	expect(gameDay(at("2026-12-10T08:59:59Z"))).toBe("2026-12-09");
	expect(gameDay(at("2026-12-10T09:00:00Z"))).toBe("2026-12-10");
	expect(gameDay(at("2026-12-10T23:30:00Z"))).toBe("2026-12-10");
	expect(gameDay(at("2026-12-11T00:10:00Z"))).toBe("2026-12-10");
});

test("the day start and the next reset bracket the moment", () => {
	const now = at("2026-12-10T03:15:00Z");
	expect(gameDayStart(now).toISOString()).toBe("2026-12-09T09:00:00.000Z");
	expect(nextGameReset(now).toISOString()).toBe("2026-12-10T09:00:00.000Z");
	expect(nextGameReset(at("2026-12-10T09:00:00Z")).toISOString()).toBe(
		"2026-12-11T09:00:00.000Z"
	);
});

test("another reset hour moves the day", () => {
	expect(gameDay(at("2026-12-10T00:30:00Z"), 0)).toBe("2026-12-10");
	expect(gameDay(at("2026-12-10T00:30:00Z"), 1)).toBe("2026-12-09");
});

const bag = (id: string, keys: string[]): DailyJobBag => ({
	id,
	jobs: keys.map((key) => ({
		key,
		targets: [
			{ amount: 20, key: "GoblinHard", name: "Drog Scale", sources: [] },
		],
		text: `Collect 20 ${key}`,
	})),
	pick: 2,
	rewards: ["3000 XP"],
});

test("job ids are unique per pool and job", () => {
	const place = { bags: [bag("24/3", ["A", "B"]), bag("25/0", ["A"])] };
	expect(placeJobs(place).map((item) => item.id)).toEqual([
		"24/3:A",
		"24/3:B",
		"25/0:A",
	]);
	expect(dailyJobId({ id: "1/2" }, { key: "K" })).toBe("1/2:K");
});

test("a changed amount shows as one change of that job", () => {
	const before = bag("24/3", ["A", "B"]);
	const after = bag("24/3", ["B", "A"]);
	const target = after.jobs[1]?.targets[0];
	if (target) {
		target.amount = 30;
	}
	const changes = diffFields(
		{ data: { dailyJobs: [before] } } as never,
		{ data: { dailyJobs: [after] } } as never
	);
	expect(changes).toEqual([
		{
			after: 30,
			before: 20,
			path: "data.dailyJobs[24/3].jobs[A].targets[GoblinHard].amount",
		},
	]);
});

test("reward lines read as amount and item", () => {
	expect(rewardLine("3000 XP")).toEqual({
		amount: 3000,
		name: "XP",
		text: "3000 XP",
		xp: true,
	});
	expect(rewardLine("5 x Merch Credits")).toEqual({
		amount: 5,
		name: "Merch Credits",
		text: "5 x Merch Credits",
		xp: false,
	});
	expect(rewardLine("Cluckaboo").amount).toBe(1);
});

test("rewards group per item: XP, then currencies, then records by name", () => {
	const core = {
		key: "DodgeGemRare",
		kind: "upgradeCore" as const,
		slug: "charged-dodge",
	};
	const groups = groupRewards(
		[
			"1 x Charged Dodge Upgrade Core",
			"5000 XP",
			"5 x Merch Credits",
			"2000 XP",
			"5 x Merch Credits",
			"1 x Charged Dodge Upgrade Core",
			"10000 XP",
		].map((line) =>
			line.includes("Dodge")
				? { ...rewardLine(line), iconUrl: "/i.webp", record: core }
				: rewardLine(line)
		)
	);
	expect(groups).toEqual([
		{ amounts: [2000, 5000, 10_000], name: "XP", xp: true },
		{ amounts: [5], name: "Merch Credits", xp: false },
		{
			amounts: [1],
			iconUrl: "/i.webp",
			name: "Charged Dodge Upgrade Core",
			record: core,
			xp: false,
		},
	]);
});
