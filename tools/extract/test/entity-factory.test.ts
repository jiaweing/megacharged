import { expect, test } from "bun:test";

import {
	draftEntity,
	hashContent,
	statsFrom,
} from "../src/import/entity-factory";

/* Made-up rows and records. */

const RELEASED = { released: true, rule: "fixture" };

test("the content hash ignores key order and sees every value", () => {
	const first = hashContent({ a: 1, b: { c: [1, { d: 2, e: 3 }], f: "x" } });
	const reordered = hashContent({
		a: 1,
		b: { c: [1, { d: 2, e: 3 }], f: "x" },
	});
	expect(reordered).toBe(first);
	expect(hashContent({ a: 1, b: { c: [1, { d: 2, e: 4 }], f: "x" } })).not.toBe(
		first
	);
	expect(hashContent({ list: [1, 2] })).not.toBe(hashContent({ list: [2, 1] }));
});

test("a draft entity gets a clean name, a slug and search text", () => {
	const entity = draftEntity({
		data: { areas: [] },
		description: "<cff0000>Hits hard</c>\nand fast",
		gameVersion: "1.0.0",
		key: "TID_BIG_SWORD",
		keywords: ["Sword Zone"],
		kind: "weapon",
		name: "BIG SWORD",
		release: RELEASED,
	});
	expect(entity.name).toBe("Big Sword");
	expect(entity.slug).toBe("big-sword");
	expect(entity.description).toBe("Hits hard\nand fast");
	expect(entity.searchText).toBe(
		"big sword tid_big_sword hits hard\nand fast sword zone"
	);
	expect(entity.released).toBe(true);
	expect(entity.releaseRule).toBe("fixture");
});

test("the content hash of a draft follows its visible content only", () => {
	const input: Parameters<typeof draftEntity>[0] = {
		data: { areas: [] },
		gameVersion: "1.0.0",
		key: "TID_BIG_SWORD",
		kind: "weapon",
		name: "Big Sword",
		release: RELEASED,
	};
	const base = draftEntity(input).contentHash;
	expect(draftEntity({ ...input, gameVersion: "1.1.0" }).contentHash).toBe(
		base
	);
	expect(draftEntity({ ...input, name: "Bigger Sword" }).contentHash).not.toBe(
		base
	);
});

test("stats keep the source column and skip empty cells", () => {
	const row = { Damage: 12, Name: "sword", Range: "", Speed: 0 };
	expect(
		statsFrom(row, "weapons", ["Damage", "Range", "Speed", "Missing"])
	).toEqual([
		{ label: "Damage", source: "weapons.Damage", value: 12 },
		{ label: "Speed", source: "weapons.Speed", value: 0 },
	]);
	expect(statsFrom(undefined, "weapons", ["Damage"])).toEqual([]);
});
