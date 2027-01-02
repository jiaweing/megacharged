/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { DiffChange, VersionDiff } from "@mocodb/game-data/api";

import { cutSections, drawSteps, patchView } from "./patch-view";
import type { ChangeSection } from "./patches";

/* Made-up versions and changes. */

const change = (kind: DiffChange["kind"], name: string): DiffChange => ({
	key: name.toUpperCase(),
	kind,
	name,
	slug: name.toLowerCase(),
});

const diff: VersionDiff = {
	added: [change("weapon", "Axe"), change("boss", "Bell")],
	changed: [
		{
			...change("boss", "Ogre"),
			fields: [
				{ after: "Ogre", before: "Troll", path: "name" },
				{ after: "scene_2", before: "scene_1", path: "data.scene" },
			],
			moreFields: 12,
		},
	],
	gameVersion: "2.0.0",
	linked: {
		"area:CASTLE": {
			key: "CASTLE",
			kind: "area",
			name: "Castle",
			slug: "castle",
		},
	},
	previousVersion: "1.0.0",
	removed: [change("boss", "Crab")],
};

const keysOf = (sections: readonly ChangeSection[]) =>
	sections.flatMap((section) =>
		section.groups.flatMap((group) => group.items.map((item) => item.key))
	);

describe("patchView", () => {
	const view = patchView(diff);

	test("keeps every record, in reading order", () => {
		expect(keysOf(view.sections)).toEqual(["BELL", "AXE", "OGRE", "CRAB"]);
		expect(view.gameVersion).toBe("2.0.0");
		expect(view.previousVersion).toBe("1.0.0");
	});

	test("says what changed in words, without the raw fields", () => {
		const [ogre] = view.sections[1]?.groups[0]?.items ?? [];
		expect(ogre?.changes?.rows).toEqual([
			{
				after: { text: "Ogre" },
				before: { text: "Troll" },
				label: "Name",
				path: "name",
			},
		]);
		expect(ogre?.changes?.note).toBeDefined();
		const sent = JSON.stringify(view);
		for (const raw of ["fields", "moreFields", "scene_1", "linked", "CASTLE"]) {
			expect(sent).not.toContain(raw);
		}
	});

	test("has no section for a version that changed nothing", () => {
		expect(
			patchView({ ...diff, added: [], changed: [], removed: [] }).sections
		).toEqual([]);
	});
});

describe("drawSteps", () => {
	const { sections } = patchView(diff);

	test("starts with the first changes and ends with all of them", () => {
		expect(drawSteps(sections, 1, 1)).toEqual([1, 2, 3, 4]);
		expect(drawSteps(sections, 1, 100)).toEqual([1, 4]);
	});

	test("counts the rows of a changed record", () => {
		/* Axe is one row, Ogre two, Crab one. */
		expect(drawSteps(sections, 1, 3)).toEqual([1, 3, 4]);
	});

	test("is one step when the first changes are all there are", () => {
		expect(drawSteps(sections, 40, 40)).toEqual([4]);
		expect(drawSteps([], 40, 40)).toEqual([0]);
	});

	test("every step shows the changes before it and some more", () => {
		const steps = drawSteps(sections, 1, 2);
		const shown = steps.map((limit) => keysOf(cutSections(sections, limit)));
		expect(shown.at(-1)).toEqual(keysOf(sections));
		shown.slice(1).forEach((keys, index) => {
			const before = shown[index] ?? [];
			expect(keys.slice(0, before.length)).toEqual(before);
			expect(keys.length).toBeGreaterThan(before.length);
		});
	});
});
