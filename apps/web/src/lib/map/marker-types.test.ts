/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import fixture from "./fixtures/marker-types-14.4.0.json";
import { landmark } from "./marker-sort";
import {
	categorySigns,
	categoryType,
	iconSource,
	MARKER_TYPE_LIST,
	MARKER_TYPES,
	type MarkerType,
	type MarkerTypeDef,
	signOf,
	typesOf,
} from "./marker-types";
import { CATEGORIES, type Glyph } from "./model";

/** The game's map signs as the art API serves them for 14.4.0, with made up addresses. */
const signsOf = (names: readonly string[]): Map<string, Glyph> =>
	new Map(
		names.map((name) => [name, { name, tint: false, url: `/sign/${name}` }])
	);
const SIGNS = signsOf(fixture.signs);

const def = (type: MarkerType): MarkerTypeDef => MARKER_TYPES[type];

describe("marker type table", () => {
	test("every type is in a category, and every category has a type", () => {
		for (const type of MARKER_TYPE_LIST) {
			expect(CATEGORIES).toContain(def(type).cat);
		}
		for (const cat of CATEGORIES) {
			expect(typesOf(cat).length).toBeGreaterThan(0);
		}
	});

	test("every sign the table names is a map sign of the 14.4.0 art", () => {
		for (const type of MARKER_TYPE_LIST) {
			expect(def(type).signs.length).toBeGreaterThan(0);
			for (const name of def(type).signs) {
				expect(fixture.signs).toContain(name);
			}
		}
	});

	test("every type gets a game sign from the 14.4.0 art, so no pin is ever a plain dot", () => {
		for (const type of MARKER_TYPE_LIST) {
			expect(signOf(type, SIGNS)?.name).toBe(def(type).signs[0]);
		}
	});

	test("the types the game has no sign for are listed as needing a drawn icon", () => {
		expect(
			MARKER_TYPE_LIST.filter((type) => def(type).needsDrawn).sort()
		).toEqual(["interactionPoint", "landmark", "monster", "viewpoint"]);
	});

	test("a category row shows the sign of its lead type, borrowed only where the category has nothing else", () => {
		for (const cat of CATEGORIES) {
			const lead = categoryType(cat);
			expect(def(lead).cat).toBe(cat);
			const ownSign = typesOf(cat).some((type) => !def(type).needsDrawn);
			expect(Boolean(def(lead).needsDrawn)).toBe(!ownSign);
		}
		expect(categoryType("monster")).toBe("monster");
		expect(categoryType("travel")).toBe("fastTravel");
		expect(categoryType("landmark")).toBe("npc");
		const rows = categorySigns(SIGNS);
		for (const cat of CATEGORIES) {
			expect(rows[cat]).toEqual(signOf(categoryType(cat), SIGNS));
		}
	});

	test("fast travel and the other travel points take the game's own signs", () => {
		const sign = (type: MarkerType) => signOf(type, SIGNS)?.name;
		expect(sign("fastTravel")).toBe("teleport-camapign");
		expect(sign("fastTravelLocked")).toBe("teleport-locked");
		expect(sign("teleportGate")).toBe("teleport");
		expect(sign("teleportGateLocked")).toBe("teleport-locked");
		expect(sign("mocoStation")).toBe("bonfire-campaign");
		expect(sign("chaosFog")).toBe("encounter-all");
		expect(sign("trader")).toBe("traders");
	});

	test("a sign the art lacks falls back to the next one the table names", () => {
		const plain = signsOf(fixture.signs.filter((n) => !n.endsWith("campaign")));
		expect(plain.has("bonfire-campaign")).toBe(false);
		expect(signOf("mocoStation", plain)?.name).toBe("bonfire");
		const noPortal = signsOf(
			fixture.signs.filter((n) => n !== "teleport-camapign")
		);
		expect(signOf("fastTravel", noPortal)?.name).toBe("teleport");
		expect(signOf("fastTravel", new Map())).toBeUndefined();
	});

	test("where a picture comes from, for the data-icon hook", () => {
		const glyph = signOf("viewpoint", SIGNS);
		expect(iconSource({ glyph, iconUrl: "/icon.webp", type: "boss" })).toBe(
			"own"
		);
		expect(iconSource({ glyph, type: "fastTravel" })).toBe("sign");
		expect(iconSource({ glyph, type: "viewpoint" })).toBe("needs-drawn");
		expect(iconSource({ type: "fastTravel" })).toBe("offline");
	});
});

describe("landmark props of the 14.4.0 map scripts", () => {
	test("each prop name sorts into its marker type", () => {
		const expected: Record<string, MarkerType> = {
			"fast travel point": "fastTravel",
			"fast travel point broken": "fastTravelLocked",
			"generic interactionpoint findjax": "interactionPoint",
			"generic interactionpoint sacredsite": "interactionPoint",
			"generic npc guide": "npc",
			"moco station": "mocoStation",
			"one time chest interactable": "chest",
			"quest jax": "questGiver",
			"quest mega mecha broken": "questGiver",
			"rift entrance 1": "riftEntrance",
			"souls main quest post": "mainQuestPost",
			"spirit soldier pitchfork": "landmark",
			"teleport gate": "teleportGate",
			"teleport gate coming soon": "teleportGateLocked",
			"trader spirit": "trader",
			viewpoint: "viewpoint",
		};
		for (const [label, type] of Object.entries(expected)) {
			expect(landmark(label)?.type).toBe(type);
		}
		expect(landmark("test chest")).toBeUndefined();
	});

	test("a gate the game has not opened reads as locked, never as coming soon", () => {
		expect(landmark("teleport gate coming soon")?.label).toBe(
			"Teleport gate (locked)"
		);
		expect(landmark("teleport gate")?.label).toBe("Teleport gate");
	});

	test("props whose name runs words together read as the game words them", () => {
		expect(landmark("generic interactionpoint sacredsite")?.label).toBe(
			"Sacred site"
		);
		expect(landmark("generic interactionpoint sacredsite 2")?.label).toBe(
			"Sacred site"
		);
		expect(landmark("generic interactionpoint findjax")?.label).toBe(
			"Find Jax"
		);
		expect(landmark("spirit soldier pitchfork")?.label).toBe(
			"Spirit soldier pitchfork"
		);
	});

	test("every type has a rank and a cluster rule; bosses lead, zones never merge", () => {
		for (const type of MARKER_TYPE_LIST) {
			const entry = MARKER_TYPES[type];
			expect(Number.isFinite(entry.rank)).toBe(true);
			expect(entry.cluster.mode).toBeDefined();
		}
		const rank = (type: MarkerType) => MARKER_TYPES[type].rank;
		// Bosses, quests and ways around come before chests and landmarks.
		expect(rank("boss")).toBeLessThan(rank("questGiver"));
		expect(rank("campaignBoss")).toBe(rank("boss"));
		expect(rank("mainQuestPost")).toBeLessThan(rank("fastTravel"));
		expect(rank("fastTravel")).toBeLessThan(rank("monster"));
		expect(rank("mocoStation")).toBeLessThan(rank("chest"));
		expect(rank("fogArea")).toBeLessThan(rank("chest"));
		expect(rank("monster")).toBeLessThan(rank("fogArea"));
		expect(rank("landmark")).toBeGreaterThan(rank("trader"));
		expect(MARKER_TYPES.boss.cluster.mode).toBe("lead");
		expect(MARKER_TYPES.fogArea.cluster.mode).toBe("shape");
		expect(MARKER_TYPES.monster.cluster.splitTilePx).toBeGreaterThan(
			MARKER_TYPES.chest.cluster.splitTilePx
		);
	});

	test("every prop of the fixture sorts into a type of the table", () => {
		const props = fixture.markers.filter((marker) => marker.layer === "poi");
		expect(props.length).toBe(27);
		for (const marker of props) {
			const type = landmark(marker.label)?.type;
			expect(type && MARKER_TYPE_LIST.includes(type)).toBe(true);
		}
	});
});
