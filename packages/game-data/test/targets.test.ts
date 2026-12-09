import { expect, test } from "bun:test";

import { diffFields } from "../src/field-diff";
import { SPEEDRUN_CREDIT, speedrunCategory } from "../src/speedrun";
import {
	scoreTarget as score,
	timeTarget as time,
} from "../src/target-fixtures";
import {
	clockTime,
	hardestTarget,
	isTarget,
	isTargetKind,
	parseTargetIdentity,
	targetIdentity,
	targetLabel,
	targetsOf,
	targetValue,
	targetWeapons,
} from "../src/targets";
import { timeLimitLabel } from "../src/text";

const list = [
	score(2, 700),
	time(2, 30, "Speedshot"),
	score(1, 500),
	time(1, 70, "Speedshot"),
];

test("goals of one measure come in goal order", () => {
	expect(targetsOf(list, "score").map((target) => target.value)).toEqual([
		500, 700,
	]);
	expect(targetsOf(list, "time").map((target) => target.value)).toEqual([
		70, 30,
	]);
});

test("the hardest goal is the highest score or the shortest time", () => {
	expect(hardestTarget(list, "score")?.value).toBe(700);
	expect(hardestTarget(list, "time")?.value).toBe(30);
	expect(hardestTarget([], "time")).toBeUndefined();
});

test("values read as a player reads them, from the stored number only", () => {
	expect(clockTime(70)).toBe("1:10");
	expect(clockTime(25)).toBe("0:25");
	expect(clockTime(120)).toBe("2:00");
	expect(targetValue(score(5, 1200))).toBe("1,200 points");
	expect(targetValue(time(1, 85))).toBe("1:25");
	expect(targetLabel(score(3, 900))).toBe("Score goal 3");
	expect(targetLabel(time(1, 85))).toBe("Time goal 1");
});

test("a place names each weapon once", () => {
	expect(targetWeapons(list)).toEqual(["Speedshot"]);
	expect(targetWeapons([score(1, 500)])).toEqual([]);
});

test("only rifts and dojos have targets and a speedrun.com category", () => {
	expect(isTargetKind("rift")).toBe(true);
	expect(isTargetKind("dojo")).toBe(true);
	expect(isTargetKind("area")).toBe(false);
	expect(speedrunCategory("rift")?.url).toBe(
		"https://www.speedrun.com/moco?h=rifts&x=n2yyll72"
	);
	expect(speedrunCategory("dojo")?.name).toBe("Dojos");
	expect(speedrunCategory("area")).toBeUndefined();
	expect(SPEEDRUN_CREDIT).toBe("Run data: speedrun.com, CC BY-NC");
});

test("a target is told apart by its measure and goal number", () => {
	expect(isTarget(score(3, 900))).toBe(true);
	expect(isTarget({ goal: 1, measure: "speed", value: 3 })).toBe(false);
	expect(isTarget({ label: "Damage", value: 3 })).toBe(false);
	expect(targetIdentity(score(3, 900))).toBe("score:3");
	expect(parseTargetIdentity("time:2")).toEqual({ goal: 2, measure: "time" });
	expect(parseTargetIdentity("weapon:Old")).toBeUndefined();
	expect(
		diffFields(
			[score(1, 500), score(3, 900)],
			[score(3, 950), score(1, 500)],
			"data.targets"
		)
	).toEqual([{ after: 950, before: 900, path: "data.targets[score:3].value" }]);
});

test("a time limit reads in minutes when it is whole minutes", () => {
	expect(timeLimitLabel(180)).toBe("3 min");
	expect(timeLimitLabel(45)).toBe("45 s");
	expect(timeLimitLabel(0)).toBeUndefined();
	expect(timeLimitLabel(undefined)).toBeUndefined();
});
