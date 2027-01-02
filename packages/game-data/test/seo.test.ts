import { expect, test } from "bun:test";

import type { EntityDetail } from "../src/api";
import type { ResolvedRef, Stat } from "../src/entity";
import {
	breadcrumbLd,
	DESCRIPTION_LIMIT,
	fitSentences,
	jsonLdText,
	kindListLd,
	llmsText,
	nameList,
	recordDescription,
	recordTitle,
	statPhrase,
	websiteLd,
} from "../src/seo";

/* Made-up records in the API's shape; the names follow the live data's style. */

const stat = (label: string, value: number | string): Stat => ({
	label,
	source: "test.Column",
	value,
});

const ref = (
	kind: ResolvedRef["kind"],
	key: string,
	name: string
): ResolvedRef => ({ key, kind, name, slug: key.toLowerCase() });

const linkedOf = (refs: ResolvedRef[]) =>
	Object.fromEntries(refs.map((item) => [`${item.kind}:${item.key}`, item]));

const record = (fields: Partial<EntityDetail>): EntityDetail => ({
	data: {} as EntityDetail["data"],
	firstSeenVersion: "1.0.0",
	gameVersion: "1.0.0",
	key: "KEY",
	kind: "boss",
	lastSeenVersion: "1.0.0",
	linked: {},
	name: "Name",
	refs: [],
	releaseRule: "test",
	slug: "name",
	stats: [],
	...fields,
});

test("titles carry the variant that tells same-name records apart", () => {
	expect(
		recordTitle({ kind: "rift", name: "Dead End", variant: "3 min" })
	).toBe("Dead End, 3 min (Rift)");
	expect(recordTitle({ kind: "boss", name: "Bone Smasher" })).toBe(
		"Bone Smasher (Boss)"
	);
});

test("lists names with a count of the rest", () => {
	expect(nameList([])).toBe("");
	expect(nameList(["A"])).toBe("A");
	expect(nameList(["A", "B"])).toBe("A and B");
	expect(nameList(["A", "B", "C"])).toBe("A, B and C");
	expect(nameList(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
	expect(nameList(["A", "B", "C", "D"], 1)).toBe("A and 3 more");
});

test("says game units as seconds and percent", () => {
	expect(statPhrase(stat("Cooldown ms", 14_000))).toBe("cooldown 14 s");
	expect(statPhrase(stat("Health buff permille", 300))).toBe("health buff 30%");
	expect(statPhrase(stat("Damage", 1281))).toBe("damage 1,281");
	expect(statPhrase(stat("Immune to stun", "yes"))).toBeUndefined();
});

test("fits sentences to the limit, shortening lists before dropping them", () => {
	const first = "x".repeat(100);
	expect(fitSentences([first, "y".repeat(70), "Short."])).toBe(
		`${first} Short.`
	);
	expect(fitSentences([first, ["z".repeat(80), "Fits."]])).toBe(
		`${first} Fits.`
	);
	expect(fitSentences([undefined, "Only."])).toBe("Only.");
});

test("describes a boss by its health and where it fights", () => {
	const places = [
		ref("rift", "R1", "Dead End"),
		ref("rift", "R2", "Dead End"),
		ref("dojo", "D1", "Boss Beat"),
		ref("area", "A1", "Infested Forest"),
		ref("area", "A2", "Castle Walls"),
	];
	const text = recordDescription(
		record({
			data: {
				spawns: places.map((place) => ({
					area: { key: place.key, kind: place.kind },
					encounter: false,
					placements: 1,
					zone: "Z",
				})),
				variants: [],
			},
			linked: linkedOf(places),
			name: "Bone Smasher",
			stats: [stat("Health", 97_200)],
		})
	);
	expect(text).toStartWith(
		"Bone Smasher is a boss in mo.co with 97,200 health. Found in Dead End, Boss Beat, Infested Forest and 1 more."
	);
});

test("describes a rift by its run, bosses and monsters, without raw world codes", () => {
	const linked = [
		ref("boss", "B", "Bone Smasher"),
		ref("monster", "M1", "Drog"),
		ref("monster", "M2", "Jumper"),
	];
	const rift = record({
		data: {
			bosses: [{ key: "B", kind: "boss" }],
			enemyModifiers: { boss: {}, large: {}, small: {} },
			monsters: [
				{ key: "M1", kind: "monster" },
				{ key: "M2", kind: "monster" },
			],
			playerCount: 3,
			randomEvents: [],
			scene: "s",
			sceneType: "Dungeon",
			timeInSeconds: 180,
			worldType: "Dragonling",
		},
		kind: "rift",
		linked: linkedOf(linked),
		name: "Dead End",
	});
	expect(recordDescription(rift)).toBe(
		"Dead End is a 3 min rift for up to 3 players in mo.co, in the Dragonling world. Boss: Bone Smasher. Monsters: Drog and Jumper."
	);
	// The variant already says the time; a dojo's MocoGym is no world to name.
	const dojo = record({
		data: {
			bosses: [],
			dungeonWinCondition: "KillAllMonsters",
			enemyModifiers: { boss: {}, large: {}, small: {} },
			monsters: [],
			playerCount: 1,
			randomEvents: [],
			scene: "s",
			sceneType: "Dungeon",
			timeInSeconds: 120,
			worldType: "MocoGym",
		},
		kind: "dojo",
		name: "Boss Beat",
		variant: "2 min",
	});
	expect(recordDescription(dojo)).toBe(
		"Boss Beat, 2 min is a solo dojo in mo.co. Win by defeating every monster."
	);
});

test("describes gear with the game's own text and its stats", () => {
	const core = record({
		description: "Increases maximum health for you and your pets",
		kind: "upgradeCore",
		name: "Megacharged Max Health Upgrade Core",
		stats: [stat("Rarity", 3), stat("Health buff permille", 300)],
	});
	expect(recordDescription(core)).toBe(
		"Megacharged Max Health Upgrade Core, an upgrade core in mo.co: increases maximum health for you and your pets. Health buff 30%."
	);
	const gadget = record({
		kind: "gadget",
		name: "Pepper Spray",
		stats: [
			stat("Estimated xp level", 12),
			stat("Damage", 480),
			stat("Cooldown ms", 14_000),
		],
	});
	expect(recordDescription(gadget)).toBe(
		"Pepper Spray is a gadget in mo.co. Damage 480, cooldown 14 s."
	);
});

test("never runs past the limit when the first sentence fits", () => {
	const monsters = Array.from({ length: 40 }, (_, index) =>
		ref("monster", `M${index}`, `Monster with a long name ${index}`)
	);
	const text = recordDescription(
		record({
			data: {
				areas: [],
			} as unknown as EntityDetail["data"],
			kind: "area",
			linked: linkedOf(monsters),
			name: "Downtown Chaos",
		})
	);
	expect(text.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
	expect(text).toContain("Monsters: Monster with a long name 0");
});

test("structured data names the site, the game and the trail", () => {
	expect(websiteLd()).toMatchObject({
		"@type": "WebSite",
		about: { name: "mo.co", publisher: { name: "Supercell" } },
		creator: {
			"@type": "Person",
			name: "Jia Wei",
			url: "https://jiaweing.com",
		},
		sameAs: ["https://github.com/jiaweing/megacharged"],
		url: "https://mc.jiaweing.com/",
	});
	expect(
		breadcrumbLd("rift", {
			name: "Dead End",
			slug: "dead-end",
			variant: "3 min",
		}).itemListElement
	).toEqual([
		{
			"@type": "ListItem",
			item: "https://mc.jiaweing.com/",
			name: "Megacharged",
			position: 1,
		},
		{
			"@type": "ListItem",
			item: "https://mc.jiaweing.com/db/rifts",
			name: "Rifts",
			position: 2,
		},
		{
			"@type": "ListItem",
			item: "https://mc.jiaweing.com/db/rifts/dead-end",
			name: "Dead End, 3 min",
			position: 3,
		},
	]);
	expect(
		kindListLd("boss", [{ name: "Bone Smasher", slug: "bone-smasher" }])
			.mainEntity
	).toMatchObject({
		itemListElement: [
			{ position: 1, url: "https://mc.jiaweing.com/db/bosses/bone-smasher" },
		],
		numberOfItems: 1,
	});
});

test("JSON-LD text cannot close its script tag", () => {
	expect(jsonLdText({ name: "</script><b>" })).toBe(
		'{"name":"\\u003c/script>\\u003cb>"}'
	);
});

test("llms.txt lists each kind with its real count", () => {
	const blurbs = Object.fromEntries(
		["area", "boss", "rift"].map((kind) => [kind, `${kind} blurb.`])
	) as Parameters<typeof llmsText>[0]["blurbs"];
	const text = llmsText({
		blurbs,
		entries: [{ kind: "boss" }, { kind: "boss" }, { kind: "rift" }],
		latest: "14.4.0",
		patches: false,
	});
	expect(text).toStartWith("# Megacharged\n");
	expect(text).toContain("Data from game version 14.4.0.");
	expect(text).toContain(
		"- [Bosses](https://mc.jiaweing.com/db/bosses): 2 released. boss blurb."
	);
	expect(text).toContain(
		"- [Rifts](https://mc.jiaweing.com/db/rifts): 1 released."
	);
	expect(text).toContain(
		"- [Source code](https://github.com/jiaweing/megacharged):"
	);
	expect(text).not.toContain("Areas");
	expect(text).not.toContain("Patch notes");
});

test("a cosmetic says what it is and how the game gives it out", () => {
	const ride = record({
		data: {
			collection: "Wayward Warrior",
			rarity: "Epic",
			sources: [
				{ name: "Bat Sprint", reward: 3, track: "premium", type: "sprint" },
			],
		},
		kind: "ride",
		name: "Cluckaboo – Scarlet",
	});
	expect(recordDescription(ride)).toContain(
		"Cluckaboo – Scarlet is an epic ride in mo.co, from the Wayward Warrior collection. A premium reward of the Bat Sprint."
	);
	const outfit = record({
		data: { rarity: "Basic" },
		kind: "outfit",
		name: "Plain Tee – Red",
	});
	const text = recordDescription(outfit);
	expect(text).toContain("Plain Tee – Red is a basic outfit in mo.co.");
	expect(text).not.toContain("reward");
});

test("a mutation says its weapon, what it changes and what it needs", () => {
	const bow = ref("weapon", "Bow", "Paper Bow");
	const text = recordDescription(
		record({
			data: {
				chaosEnergy: 1000,
				level: 6,
				sourceName: "Dash",
				weapon: { key: "Bow", kind: "weapon" },
				weaponName: "Old Bow",
			},
			kind: "mutation",
			linked: linkedOf([bow]),
			name: "Dash (Mutant)",
		})
	);
	expect(text).toContain(
		"Dash (Mutant) is a weapon mutation for Paper Bow in mo.co. Changes Dash. Needs weapon level 6. Costs 1,000 Chaos Energy."
	);
});

test("a landmark says its area and how its story starts", () => {
	const text = recordDescription(
		record({
			data: { area: { key: "Meadow", kind: "area" } },
			description: "A very old swing. Nobody uses it.",
			kind: "landmark",
			linked: linkedOf([ref("area", "Meadow", "Paper Meadow")]),
			name: "Old Swing",
		})
	);
	expect(text).toContain(
		"Old Swing is a landmark of Paper Meadow in mo.co. A very old swing."
	);
	expect(text).not.toContain("Nobody");
});
