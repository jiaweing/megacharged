/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	firstSeenNote,
	type LinkedRefs,
	labelOf,
	moreChanges,
	showChange,
	showValue,
} from "./history";

/* Made-up records and paths in the shapes the field diff writes. */

const linked: LinkedRefs = {
	"area:W01_OA01": {
		key: "W01_OA01",
		kind: "area",
		name: "Shrine Village",
		slug: "shrine-village",
	},
	"weapon:OldSword": {
		key: "OldSword",
		kind: "weapon",
		name: "Old Sword",
		slug: "old-sword",
		variant: "Tier 2",
	},
};

describe("labelOf", () => {
	test("plain fields read as the page names them", () => {
		expect(labelOf("name").label).toBe("Name");
		expect(labelOf("description").label).toBe("Description");
		expect(labelOf("variant").label).toBe("Variant");
	});

	test("a stat reads as its label on the stat sheet", () => {
		expect(labelOf("stats.Damage")).toEqual({
			label: "Damage",
			stat: "Damage",
		});
		expect(labelOf("stats.Cooldown ms").label).toBe("Cooldown");
		expect(labelOf("stats.Stage2 health percent").label).toBe("Stage 2 health");
	});

	test("gear levels count from 1 and keep the stat label", () => {
		expect(labelOf("data.levels[2].Heal per hit")).toEqual({
			label: "Level 3, heal per hit",
			stat: "Heal per hit",
		});
	});

	test("creature variants and spawns name the variant and the place", () => {
		expect(
			labelOf("data.variants[BeetleVaultElite].stats.Movement speed").label
		).toBe("Variant Beetle Vault Elite, movement speed");
		expect(
			labelOf("data.spawns[area:W01_OA01/Zone 3].placements", linked).label
		).toBe("Spawns in Shrine Village, zone Zone 3, places on the map");
	});

	test("lists by index, quest steps and map fields", () => {
		expect(labelOf("data.steps[0].reward").label).toBe("Step 1, reward");
		expect(labelOf("data.steps[1].objectives[0]").label).toBe(
			"Step 2, objective 1"
		);
		expect(labelOf("data.map.width").label).toBe("Map width");
		expect(labelOf("data.map.markers[m12].x").label).toBe("Map marker m12, x");
		expect(labelOf("data.gameMode").label).toBe("Mode");
	});

	test("references and repeated identities", () => {
		expect(labelOf("refs[weapon:OldSword]").label).toBe("Linked entries");
		expect(labelOf("data.areas[area:W01_OA01].worldX", linked).label).toBe(
			"Area Shrine Village, left edge on the campaign map"
		);
		expect(labelOf("data.areas[area:W09_OA09#2]").label).toBe(
			"Area W09_OA09 (2)"
		);
	});

	test("an unknown path still reads as words", () => {
		expect(labelOf("data.someNewThing.innerValue").label).toBe(
			"Some new thing inner value"
		);
	});
});

describe("showValue", () => {
	test("numbers, booleans and empty values", () => {
		expect(showValue(1_234_567.891).text).toBe("1,234,567.89");
		expect(showValue(true).text).toBe("Yes");
		expect(showValue("").text).toBe("none");
		expect(showValue([]).text).toBe("none");
	});

	test("a stat value is formatted as the page formats that stat", () => {
		expect(showValue(12_000, {}, "Cooldown ms").text).toBe("12s");
		expect(showValue(66, {}, "Stage2 health percent").text).toBe("66%");
		expect(showValue(400, {}, "Damage").text).toBe("400");
	});

	test("a reference shows the record's name, linked when released", () => {
		expect(showValue({ key: "OldSword", kind: "weapon" }, linked)).toEqual({
			href: "/db/weapons/old-sword",
			text: "Old Sword (Tier 2)",
		});
		expect(showValue({ key: "GoneThingX", kind: "boss" }, linked)).toEqual({
			text: "Gone Thing X",
		});
	});

	test("objects are summarised, never dumped", () => {
		expect(
			showValue(
				{
					area: { key: "W01_OA01", kind: "area" },
					encounter: false,
					placements: 3,
					zone: "Zone 3",
				},
				linked
			)
		).toEqual({ href: "/db/areas/shrine-village", text: "Shrine Village" });
		expect(showValue({ id: "m1", label: "Drog", x: 4, y: 5 }).text).toBe(
			"Drog"
		);
		expect(showValue({ x: 4, y: 5 }).text).toBe("x 4, y 5");
		expect(showValue({ a: 1, b: 2, c: 3, d: 4, e: 5 }).text).toBe("5 values");
		expect(showValue({ label: "Damage", source: "s", value: 9 }).text).toBe(
			"9"
		);
		expect(showValue([1, 2, 3, 4, 5, 6]).text).toBe("6 items");
		expect(showValue(["Hit five", "Win"]).text).toBe("Hit five, Win");
		const { text } = showValue({ deep: { inner: [1, 2] }, other: { a: 1 } });
		expect(text).not.toContain("{");
	});
});

describe("showChange", () => {
	test("a changed stat keeps both sides in page units", () => {
		expect(
			showChange({ after: 10_000, before: 12_000, path: "stats.Cooldown ms" })
		).toEqual({
			after: { text: "10s" },
			before: { text: "12s" },
			label: "Cooldown",
			path: "stats.Cooldown ms",
		});
	});

	test("a field that appears or goes has one side only", () => {
		const added = showChange(
			{
				after: { key: "OldSword", kind: "weapon" },
				path: "refs[weapon:OldSword]",
			},
			linked
		);
		expect(added.before).toBeUndefined();
		expect(added.after?.text).toBe("Old Sword (Tier 2)");
		const gone = showChange({ before: 4, path: "stats.Range" });
		expect(gone.after).toBeUndefined();
		expect(gone.before?.text).toBe("4");
	});
});

test("moreChanges counts the left-out field changes", () => {
	expect(moreChanges(1)).toBe("and 1 more change");
	expect(moreChanges(1200)).toBe("and 1,200 more changes");
});

describe("first seen note", () => {
	test("says nothing while it would repeat the version shown", () => {
		expect(
			firstSeenNote({ firstSeenVersion: "14.4.0", gameVersion: "14.4.0" })
		).toBeNull();
		expect(firstSeenNote({ gameVersion: "14.4.0" })).toBeNull();
	});

	test("names the first version once the record is older than the one shown", () => {
		expect(
			firstSeenNote({ firstSeenVersion: "14.4.0", gameVersion: "14.5.0" })
		).toBe("In the data since 14.4.0");
	});
});
