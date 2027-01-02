import { expect, test } from "bun:test";

import {
	type ChangeSource,
	computeChanges,
	MAX_FIELDS_PER_CHANGE,
} from "../src/changes";
import type { EntityKind } from "../src/kinds";

/* Made-up records; nothing here comes from the game. */

const record = (
	kind: EntityKind,
	key: string,
	extra: Partial<ChangeSource> = {}
): ChangeSource => ({
	data: { areas: [] },
	key,
	kind,
	name: key.replaceAll("_", " "),
	refs: [],
	released: true,
	slug: key.replaceAll("_", "-"),
	stats: [],
	...extra,
});

const damage = (value: number) => [
	{ label: "Damage", source: "skills.Damage", value },
];

const OLD = "1.9.0";
const NEW = "1.10.0";

test("added, changed and removed against the version before", () => {
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				record("weapon", "sword", { stats: damage(12) }),
				record("weapon", "bow"),
				record("gadget", "late_gadget"),
				record("passive", "draft_charm", { released: false }),
			],
		},
		{
			gameVersion: OLD,
			records: [
				record("weapon", "sword", { stats: damage(10) }),
				record("weapon", "bow"),
				record("passive", "old_charm", { variant: "Tier 2" }),
				record("gadget", "late_gadget", { released: false }),
			],
		}
	);
	expect(
		changes.map((change) => [change.type, change.kind, change.key])
	).toEqual([
		["added", "gadget", "late_gadget"],
		["changed", "weapon", "sword"],
		["removed", "passive", "old_charm"],
	]);
	expect(changes[1]).toEqual({
		fields: [{ after: 12, before: 10, path: "stats.Damage" }],
		gameVersion: NEW,
		key: "sword",
		kind: "weapon",
		moreFields: 0,
		name: "sword",
		previousVersion: OLD,
		slug: "sword",
		type: "changed",
	});
	expect(changes[2]?.variant).toBe("Tier 2");
});

test("a record hidden now counts as removed, and is never named while hidden", () => {
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [record("weapon", "secret_cannon", { released: false })],
		},
		{ gameVersion: OLD, records: [record("weapon", "secret_cannon")] }
	);
	expect(changes.map((change) => change.type)).toEqual(["removed"]);
	const hiddenBoth = computeChanges(
		{
			gameVersion: NEW,
			records: [record("boss", "secret", { released: false })],
		},
		{
			gameVersion: OLD,
			records: [record("boss", "secret", { released: false })],
		}
	);
	expect(hiddenBoth).toEqual([]);
});

test("a reference to a hidden record is not part of the view", () => {
	const area = (refs: ChangeSource["refs"]) =>
		record("world", "meadow", { data: { areas: refs }, refs });
	const grub = { key: "grub", kind: "monster" as const };
	const warden = { key: "secret_warden", kind: "boss" as const };
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				area([grub, warden]),
				record("monster", "grub"),
				record("boss", "secret_warden", { released: false }),
			],
		},
		{ gameVersion: OLD, records: [area([grub]), record("monster", "grub")] }
	);
	expect(changes).toEqual([]);
	expect(JSON.stringify(changes)).not.toContain("secret");
});

test("a reference that is released now shows as a new reference", () => {
	const grub = { key: "grub", kind: "monster" as const };
	const area = record("area", "meadow", { refs: [grub] });
	const changes = computeChanges(
		{ gameVersion: NEW, records: [area, record("monster", "grub")] },
		{
			gameVersion: OLD,
			records: [area, record("monster", "grub", { released: false })],
		}
	);
	expect(changes.map((change) => [change.type, change.key])).toEqual([
		["added", "grub"],
		["changed", "meadow"],
	]);
	expect(changes[1]?.fields).toEqual([
		{ after: grub, path: "refs[monster:grub]" },
	]);
});

test("only the public view counts, not art or hashes", () => {
	const shown = record("weapon", "sword", { stats: damage(10) });
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				{
					...shown,
					art: { icon: "new.webp" },
					contentHash: "b",
				} as ChangeSource,
			],
		},
		{
			gameVersion: OLD,
			records: [{ ...shown, contentHash: "a" } as ChangeSource],
		}
	);
	expect(changes).toEqual([]);
});

test("more than 200 field changes are cut and counted", () => {
	const many = (offset: number) =>
		Array.from({ length: MAX_FIELDS_PER_CHANGE + 5 }, (_, index) => ({
			label: `Stat ${index}`,
			source: "table.column",
			value: index + offset,
		}));
	const [change] = computeChanges(
		{
			gameVersion: NEW,
			records: [record("monster", "grub", { stats: many(1) })],
		},
		{
			gameVersion: OLD,
			records: [record("monster", "grub", { stats: many(0) })],
		}
	);
	expect(change?.fields).toHaveLength(MAX_FIELDS_PER_CHANGE);
	expect(change?.moreFields).toBe(5);
});

test("a scene that moved to another scene kind is one change under its new kind", () => {
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				record("dojo", "W00_SOLO_TRAINING"),
				record("rift", "W01_CAVE"),
				record("weapon", "sword"),
			],
		},
		{
			gameVersion: OLD,
			records: [
				record("rift", "W00_SOLO_TRAINING"),
				record("weapon", "W01_CAVE"),
				record("weapon", "sword"),
			],
		}
	);
	expect(
		changes.map((change) => [change.type, change.kind, change.key])
	).toEqual([
		["added", "rift", "W01_CAVE"],
		["changed", "dojo", "W00_SOLO_TRAINING"],
		["removed", "weapon", "W01_CAVE"],
	]);
});

test("with bothReadOnly, a kind one version has no record of is not compared", () => {
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				record("weapon", "sword", { stats: damage(12) }),
				record("questline", "first_steps"),
			],
		},
		{
			gameVersion: OLD,
			records: [
				record("weapon", "sword", { stats: damage(10) }),
				record("boss", "old_ogre"),
			],
		},
		{ bothReadOnly: true }
	);
	expect(
		changes.map((change) => [change.type, change.kind, change.key])
	).toEqual([["changed", "weapon", "sword"]]);
});

test("with bothReadOnly, refs to a kind the older version never read are not a change", () => {
	const skin = { key: "cos_sword_01", kind: "weaponSkin" as const };
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				record("weapon", "sword", {
					data: { areas: [], skins: [skin] },
				}),
				record("weaponSkin", "cos_sword_01"),
			],
		},
		{ gameVersion: OLD, records: [record("weapon", "sword")] },
		{ bothReadOnly: true }
	);
	expect(changes).toEqual([]);
});

test("without bothReadOnly, a new list of refs is a change", () => {
	const skin = { key: "cos_sword_01", kind: "weaponSkin" as const };
	const changes = computeChanges(
		{
			gameVersion: NEW,
			records: [
				record("weapon", "sword", {
					data: { areas: [], skins: [skin] },
				}),
				record("weaponSkin", "cos_sword_01"),
			],
		},
		{ gameVersion: OLD, records: [record("weapon", "sword")] }
	);
	expect(
		changes.map((change) => [change.type, change.kind, change.key])
	).toEqual([
		["added", "weaponSkin", "cos_sword_01"],
		["changed", "weapon", "sword"],
	]);
});

test("a text no record of the kind had on one side was not read there, and is no change", () => {
	const drog = (description?: string, scientificName?: string) =>
		record("monster", "drog", {
			data: { areas: [], scientificName } as ChangeSource["data"],
			description,
		});
	const sword = (description: string) =>
		record("weapon", "sword", { description });
	const compare = (
		now: ChangeSource[],
		before: ChangeSource[],
		bothReadOnly = true
	) =>
		computeChanges(
			{ gameVersion: NEW, records: now },
			{ gameVersion: OLD, records: before },
			{ bothReadOnly }
		).flatMap((change) =>
			change.fields.map((field) => `${change.key} ${field.path}`)
		);
	const texts = [drog("Round and loud.", "Drogus minor"), sword("Sharp.")];
	expect(compare(texts, [drog(), sword("Blunt.")])).toEqual([
		"sword description",
	]);
	expect(compare([drog()], [texts[0] as ChangeSource])).toEqual([]);
	expect(compare(texts, [drog(), sword("Blunt.")], false)).toEqual([
		"drog description",
		"drog data.scientificName",
		"sword description",
	]);
	// Another monster had its text, so this one's is new.
	const grub = record("monster", "grub", { description: "Small." });
	expect(compare([...texts, grub], [drog(), sword("Sharp."), grub])).toEqual([
		"drog description",
	]);
});
