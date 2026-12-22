/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { DiffChange, VersionInfo } from "@mocodb/game-data/api";

import {
	changeSections,
	countTotal,
	diffSize,
	groupByKind,
	importedOn,
	kindCounts,
	neighbours,
	releaseDay,
	splitQuiet,
	versionTotal,
} from "./patches";

/* Made-up versions and changes. */

const change = (kind: DiffChange["kind"], name: string): DiffChange => ({
	key: name.toUpperCase(),
	kind,
	name,
	slug: name.toLowerCase(),
});

const version = (gameVersion: string, counts: VersionInfo["counts"] = {}) => ({
	contentVersion: `${gameVersion}.1`,
	counts,
	gameVersion,
	importedAt: "2026-12-03T23:30:00.000Z",
});

describe("groupByKind", () => {
	test("groups in shelf order with names A to Z", () => {
		const groups = groupByKind([
			change("weapon", "Zapper"),
			change("boss", "Ogre"),
			change("weapon", "Axe"),
			change("boss", "Bell"),
		]);
		expect(groups.map((g) => g.kind)).toEqual(["boss", "weapon"]);
		expect(groups[0]?.items.map((i) => i.name)).toEqual(["Bell", "Ogre"]);
		expect(groups[1]?.items.map((i) => i.name)).toEqual(["Axe", "Zapper"]);
	});

	test("is empty for no changes", () => {
		expect(groupByKind([])).toEqual([]);
	});
});

describe("changeSections", () => {
	const diff = {
		added: [change("weapon", "Axe"), change("boss", "Bell")],
		changed: [change("boss", "Ogre"), change("boss", "Crab")],
		gameVersion: "2.0.0",
		linked: {},
		previousVersion: "1.0.0",
		removed: [],
	};
	const names = (limit?: number) =>
		changeSections(diff, limit).map((section) =>
			section.groups.flatMap((group) => group.items.map((item) => item.name))
		);

	test("holds every change, without the kinds of change there were none of", () => {
		expect(changeSections(diff).map((section) => section.type)).toEqual([
			"added",
			"changed",
		]);
		expect(names()).toEqual([
			["Bell", "Axe"],
			["Crab", "Ogre"],
		]);
	});

	test("cuts to the first ones and still counts them all", () => {
		expect(names(3)).toEqual([["Bell", "Axe"], ["Crab"]]);
		expect(names(1)).toEqual([["Bell"], []]);
		const [added, changed] = changeSections(diff, 3);
		expect([added?.count, changed?.count]).toEqual([2, 2]);
		expect(changed?.groups[0]?.total).toBe(2);
	});
});

describe("version helpers", () => {
	test("diffSize adds the three lists", () => {
		expect(
			diffSize({
				added: [change("boss", "A")],
				changed: [change("boss", "B"), change("boss", "C")],
				gameVersion: "2.0.0",
				linked: {},
				previousVersion: "1.0.0",
				removed: [],
			})
		).toBe(3);
	});

	test("totals and per kind counts skip empty kinds", () => {
		const info = version("1.0.0", { area: 0, boss: 2, weapon: 5 });
		expect(versionTotal(info)).toBe(7);
		expect(kindCounts(info)).toEqual([
			{ count: 2, kind: "boss" },
			{ count: 5, kind: "weapon" },
		]);
	});

	test("neighbours reads a newest-first list", () => {
		const list = [version("3.0.0"), version("2.0.0"), version("1.0.0")];
		expect(neighbours(list, "2.0.0")).toEqual({
			newer: "3.0.0",
			older: "1.0.0",
		});
		expect(neighbours(list, "3.0.0")).toEqual({
			newer: undefined,
			older: "2.0.0",
		});
		expect(neighbours(list, "9.9.9")).toEqual({});
	});

	test("the import date is the day in the reader's time zone", () => {
		const info = version("1.0.0");
		expect(importedOn(info, "UTC")).toBe("3 Dec 2026");
		expect(importedOn(info, "Asia/Singapore")).toBe("4 Dec 2026");
		expect(importedOn(info, "America/Los_Angeles")).toBe("3 Dec 2026");
	});

	test("a release day reads as a date, never shifted by time zone", () => {
		expect(releaseDay("2026-12-01")).toBe("1 Dec 2026");
	});

	test("countTotal adds the three counts", () => {
		expect(countTotal({ added: 2, changed: 0, removed: 1 })).toBe(3);
	});

	test("splitQuiet keeps changed versions and the first one, names the quiet ones", () => {
		const list = [
			{
				...version("3.0.0"),
				changes: { added: 1, changed: 0, removed: 0 },
				previousVersion: "2.1.0",
			},
			{
				...version("2.1.0"),
				changes: { added: 0, changed: 0, removed: 0 },
				previousVersion: "2.0.0",
			},
			{
				...version("2.0.0"),
				changes: { added: 0, changed: 4, removed: 0 },
				previousVersion: "1.0.0",
			},
			version("1.0.0"),
		];
		const { changed, quiet } = splitQuiet(list);
		expect(changed.map((v) => v.gameVersion)).toEqual([
			"3.0.0",
			"2.0.0",
			"1.0.0",
		]);
		expect(quiet.map((v) => v.gameVersion)).toEqual(["2.1.0"]);
	});
});
