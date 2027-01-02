import { expect, test } from "bun:test";
import { compactDiff } from "@mocodb/game-data/compact";

import { cleanText, shownEntries, tidyChanges } from "./history-tidy";

const linked = {
	"area:W02_OA04": {
		key: "W02_OA04",
		kind: "area",
		name: "Castle Undercroft",
		slug: "castle-undercroft",
	},
	"monster:TID_BUG": {
		key: "TID_BUG",
		kind: "monster",
		name: "Bug",
		slug: "bug",
	},
} as const;

const TAG = /<[^>]*>/;

test("a name that only changed its capitals is no change", () => {
	const { note, rows } = tidyChanges(
		[{ after: "Alarm Bell", before: "alarm bell", path: "name" }],
		"boss"
	);
	expect(rows).toEqual([]);
	expect(note).toBeUndefined();
});

test("taking tags out never leaves a tag behind", () => {
	for (const text of [
		"<scr<b>ipt>alert(1)</scr</b>ipt>",
		"<<b>script>Pets heal<</b>/script>",
		"<P><<P>P>Increase your pets' health.</P></P>",
	]) {
		const clean = cleanText(text);
		expect(clean).not.toMatch(TAG);
		expect(cleanText(clean)).toBe(clean);
	}
});

test("markup and mojibake are no change, and read clean", () => {
	expect(cleanText("<P>Increase your pets' health.</P>")).toBe(
		"Increase your pets' health."
	);
	expect(cleanText("Summoner\uFFFDs Apprentice")).toBe(
		"Summoner\u2019s Apprentice"
	);
	const { rows } = tidyChanges(
		[
			{
				after: "<P>Increase your pets' health.</P>",
				before: "Increase your pets' health.",
				path: "description",
			},
		],
		"upgradeCore"
	);
	expect(rows).toEqual([]);
});

test("permille stats read as percent with the page's label", () => {
	const { rows } = tidyChanges(
		[{ after: 75, before: 150, path: "stats.Health buff permille" }],
		"upgradeCore"
	);
	expect(rows).toHaveLength(1);
	expect(rows[0]?.label).toBe("Health boost");
	expect(rows[0]?.before?.text).toContain("%");
	expect(rows[0]?.after?.text).toContain("%");
});

test("columns the pages never show are left out", () => {
	const { rows } = tidyChanges(
		[
			{ after: undefined, before: 16, path: "stats.Estimated xp level reg" },
			{ after: 600, before: 500, path: "stats.Movement speed" },
			{ after: "Boss", before: "", path: "data.map.legend.boss" },
			{ after: 5, before: 4, path: "data.dungeonSet" },
		],
		"boss"
	);
	expect(rows).toEqual([]);
});

test("a creature's spawns read by place, without zone ids", () => {
	const { rows } = tidyChanges(
		[
			{
				after: { key: "W02_OA04", kind: "area" },
				path: "refs[area:W02_OA04]",
			},
			{
				after: { placements: 4 },
				path: "data.spawns[area:W02_OA04/W02_OA4_BugLarge]",
			},
		],
		"monster",
		linked
	);
	expect(rows).toEqual([
		{
			after: { href: "/db/areas/castle-undercroft", text: "Castle Undercroft" },
			label: "Now spawns in",
			path: "spawns:added:0",
		},
	]);
});

test("a monster added to a rift is named and linked", () => {
	const { rows } = tidyChanges(
		[
			{
				after: { key: "TID_BUG", kind: "monster" },
				path: "data.monsters[monster:TID_BUG]",
			},
		],
		"rift",
		linked
	);
	expect(rows[0]?.label).toBe("New monster");
	expect(rows[0]?.after?.text).toBe("Bug");
});

test("a place's map changes become one line, not a count of fields", () => {
	const { note, rows } = tidyChanges(
		[{ after: 94.5, before: 97.5, path: "data.map.markers[z0].x" }],
		"area",
		{},
		5197
	);
	expect(rows).toEqual([]);
	expect(note).toBe("Its map and spawn spots changed.");
});

test("history entries with nothing a player sees are left out", () => {
	const entries = shownEntries(
		[
			{
				fields: [{ after: "Alarm Bell", before: "alarm bell", path: "name" }],
				gameVersion: "14.4.0",
				moreFields: 0,
				type: "changed",
			},
			{ fields: [], gameVersion: "8.62.0", moreFields: 0, type: "added" },
		],
		"boss"
	);
	expect(entries.map((entry) => entry.gameVersion)).toEqual(["8.62.0"]);
});

test("a place reads the same from the compact diff the site asks for", () => {
	const fields = [
		{ after: 94.5, before: 97.5, path: "data.map.markers[z0].x" },
		{ after: "Cave", before: "Old Hollow", path: "name" },
		{ after: { id: "z9" }, path: "data.map.markers[z9]" },
	];
	const change = {
		fields,
		key: "cave",
		kind: "area",
		name: "Cave",
		slug: "cave",
	} as const;
	const [compact] = compactDiff({
		added: [],
		changed: [change],
		gameVersion: "14.4.0",
		linked: {},
		removed: [],
	}).changed;
	expect(compact?.fields).toHaveLength(2);
	expect(tidyChanges(compact?.fields ?? [], "area")).toEqual(
		tidyChanges(fields, "area")
	);
});
