import { describe, expect, test } from "bun:test";

import type { StillArt } from "../src/art";
import {
	type CardArtHit,
	cardArtCandidates,
	encounterFoes,
	pickCardArt,
	questEncounters,
} from "../src/card-art";
import type { EntityRef } from "../src/entity";

/*
 * The picture of a questline, story quest or campaign card: the boss or
 * monster it involves, else its place, else its character, else its reward;
 * none of those makes a text tile. Shapes follow the 14.4.0 import
 * (A Flame, Unlit in Tangled Tunnels).
 */

const STILL: StillArt = {
	blur: "data:image/webp;base64,UklGRgAAAAA=",
	color: "#b6385b",
	height: 256,
	urls: { "1x": "/api/art/still/boss/big-red/1x.webp", "2x": "/x/2x.webp" },
	width: 256,
};

const TUNNELS: EntityRef = {
	key: "c01_m04_w01_oa_SummoningGrounds",
	kind: "area",
};
const BIG_RED: EntityRef = {
	key: "TID_DRAGONLING_BOSS_MEDIUM_OPEN",
	kind: "boss",
};
const SMASHER: EntityRef = {
	key: "TID_DRAGONLING_DUNGEON_BOSS_OPEN",
	kind: "boss",
};
const DROG: EntityRef = { key: "TID_DRAGONLING_MELEE_SMALL", kind: "monster" };
const CORE: EntityRef = { key: "AttackSpeedGemCommon", kind: "upgradeCore" };
const LUNA: EntityRef = { key: "Visitor_Luna", kind: "event" };

const place = { area: TUNNELS, scene: "c01_m04_w01_oa_summoninggrounds" };

const QUESTLINE = {
	areas: [TUNNELS],
	steps: [
		{
			key: "TID_1",
			objectives: [{ text: "unlock", type: "unlock" }],
			place,
			reward: { ref: CORE, text: "5 x Core", type: "resource" },
			text: "Bring 20 Scorcher Fangs to the Engineer",
		},
		{
			key: "TID_2",
			objectives: [
				{ markerId: "e14", text: "Clear Chaos Fog 14", type: "encounter" },
			],
			place,
			text: "Go to the Ancestral Flame entrance",
		},
	],
};

const MARKERS = [
	{ id: "e1", ref: undefined },
	{ id: "e14" },
	{ id: "e14m0", ref: DROG },
	{ id: "e14b1", ref: SMASHER },
	{ id: "e140b0", ref: BIG_RED },
	{ id: "z161", ref: BIG_RED },
];

const hitOf =
	(hits: Record<string, CardArtHit>) =>
	(ref: EntityRef): CardArtHit | undefined =>
		hits[`${ref.kind}:${ref.key}`];

describe("encounterFoes", () => {
	test("takes only the creatures of that encounter, bosses first", () => {
		expect(encounterFoes("e14", MARKERS)).toEqual([SMASHER, DROG]);
	});

	test("an encounter with no creature markers has none", () => {
		expect(encounterFoes("e1", MARKERS)).toEqual([]);
	});
});

describe("cardArtCandidates", () => {
	test("a questline: encounter foes, its places, its rewards", () => {
		const [link] = questEncounters(QUESTLINE);
		expect(link).toEqual({ markerId: "e14", place: TUNNELS });
		const foes = encounterFoes("e14", MARKERS);
		expect(cardArtCandidates("questline", QUESTLINE, foes)).toEqual({
			foe: [SMASHER, DROG],
			npc: [],
			place: [TUNNELS],
			reward: [CORE],
		});
	});

	test("a story quest: the monster to defeat, its places, the character who talks", () => {
		const story = {
			campaigns: [],
			steps: [
				{
					chatCharacter: { character: "Visitor_Luna", ref: LUNA },
					key: "Intro_3",
					quests: [
						{ key: "Intro_3_1", questLocCond: place },
						{
							key: "Intro_3_2",
							questMonsterCond: { character: "Big Red", ref: BIG_RED },
						},
					],
				},
			],
		};
		expect(cardArtCandidates("storyQuest", story)).toEqual({
			foe: [BIG_RED],
			npc: [LUNA],
			place: [TUNNELS],
			reward: [],
		});
	});

	test("a campaign: its areas", () => {
		const campaign = { areas: [{ area: TUNNELS, code: 4 }], links: [] };
		expect(cardArtCandidates("campaign", campaign).place).toEqual([TUNNELS]);
	});
});

describe("pickCardArt", () => {
	const candidates = {
		foe: [SMASHER],
		npc: [LUNA],
		place: [TUNNELS],
		reward: [CORE],
	};
	const all: Record<string, CardArtHit> = {
		"area:c01_m04_w01_oa_SummoningGrounds": {
			coverUrl: "/api/art/cover/area/tangled-tunnels/640.webp",
			name: "Tangled Tunnels",
			slug: "tangled-tunnels",
		},
		"boss:TID_DRAGONLING_DUNGEON_BOSS_OPEN": {
			name: "Smasher",
			slug: "smasher",
			still: STILL,
		},
		"event:Visitor_Luna": {
			iconUrl: "/api/art/icon/event/luna/256.webp",
			name: "Luna",
			slug: "luna",
		},
		"upgradeCore:AttackSpeedGemCommon": {
			iconUrl: "/api/art/icon/upgradeCore/core/256.webp",
			name: "Semi-Charged Attack Speed Upgrade Core",
			slug: "core",
		},
	};
	const without = (...ids: string[]) =>
		hitOf(
			Object.fromEntries(
				Object.entries(all).filter(([id]) => !ids.includes(id))
			)
		);

	test("1. the boss or monster still comes first", () => {
		expect(pickCardArt(candidates, hitOf(all))).toEqual({
			ref: { ...SMASHER, name: "Smasher", slug: "smasher" },
			source: "foe",
			still: STILL,
		});
	});

	test("2. then the place cover", () => {
		const art = pickCardArt(
			candidates,
			without("boss:TID_DRAGONLING_DUNGEON_BOSS_OPEN")
		);
		expect(art?.source).toBe("place");
		expect(art?.coverUrl).toBe("/api/art/cover/area/tangled-tunnels/640.webp");
	});

	test("3. then the character", () => {
		const art = pickCardArt(
			candidates,
			without(
				"boss:TID_DRAGONLING_DUNGEON_BOSS_OPEN",
				"area:c01_m04_w01_oa_SummoningGrounds"
			)
		);
		expect(art?.source).toBe("npc");
		expect(art?.iconUrl).toBe("/api/art/icon/event/luna/256.webp");
	});

	test("4. then the reward icon", () => {
		const art = pickCardArt(
			candidates,
			without(
				"boss:TID_DRAGONLING_DUNGEON_BOSS_OPEN",
				"area:c01_m04_w01_oa_SummoningGrounds",
				"event:Visitor_Luna"
			)
		);
		expect(art?.source).toBe("reward");
		expect(art?.ref.name).toBe("Semi-Charged Attack Speed Upgrade Core");
	});

	test("a linked record without the art its source shows is skipped", () => {
		// A boss with no still and a place with no cover do not count.
		const art = pickCardArt(
			candidates,
			hitOf({
				"area:c01_m04_w01_oa_SummoningGrounds": {
					name: "Tangled Tunnels",
					slug: "tangled-tunnels",
				},
				"boss:TID_DRAGONLING_DUNGEON_BOSS_OPEN": {
					iconUrl: "/api/art/icon/boss/smasher/256.webp",
					name: "Smasher",
					slug: "smasher",
				},
				"upgradeCore:AttackSpeedGemCommon": all[
					"upgradeCore:AttackSpeedGemCommon"
				] as CardArtHit,
			})
		);
		expect(art?.source).toBe("reward");
	});

	test("nothing with art: no picture, the card is a text tile", () => {
		expect(pickCardArt(candidates, () => undefined)).toBeUndefined();
		expect(
			pickCardArt({ foe: [], npc: [], place: [], reward: [] }, hitOf(all))
		).toBeUndefined();
	});
});
