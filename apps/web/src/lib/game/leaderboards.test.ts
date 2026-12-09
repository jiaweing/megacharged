/// <reference types="bun" />
import { expect, test } from "bun:test";
import {
	scoreTarget as score,
	timeTarget as time,
} from "@mocodb/game-data/target-fixtures";
import type { TargetPlace } from "@mocodb/game-data/targets";

import {
	boardSections,
	filterPlaces,
	kindCounts,
	placeSubline,
	placesSummary,
	sortPlaces,
} from "./leaderboards";

/* Made-up places in the shape of GET /api/targets. */

const world = (name: string) => ({
	key: name,
	kind: "world" as const,
	name,
	slug: name.toLowerCase(),
});

const PLACES: TargetPlace[] = [
	{
		key: "SQUARE",
		kind: "rift",
		name: "Ceremonial Square",
		slug: "ceremonial-square",
		targets: [score(1, 500), score(2, 700), score(3, 900)],
		timeLimit: 180,
		world: world("Dragonling"),
	},
	{
		key: "MOLTEN",
		kind: "rift",
		name: "Molten Score",
		slug: "molten-score",
		targets: [score(1, 400), score(5, 1200)],
		timeLimit: 240,
		world: world("Cat"),
	},
	{
		key: "SCAV_2",
		kind: "rift",
		name: "Scavengers",
		slug: "scavengers-tier-2",
		targets: [score(1, 500)],
		timeLimit: 180,
		variant: "Tier 2",
		world: world("Dragonling"),
	},
	{
		key: "JAX",
		kind: "dojo",
		name: "Jax Beat",
		slug: "jax-beat",
		targets: [time(1, 80, "Techno Fists"), time(2, 60, "Techno Fists")],
		timeLimit: 120,
		world: world("MocoGym"),
	},
	{
		key: "SNOUT",
		kind: "dojo",
		name: "Snouter Chase",
		slug: "snouter-chase",
		targets: [time(1, 60, "Head Banger"), time(2, 25, "Head Banger")],
		timeLimit: 120,
		world: world("MocoGym"),
	},
];

const names = (places: TargetPlace[]) => places.map((place) => place.name);

test("search matches every word over name, variant, world and weapon", () => {
	expect(names(filterPlaces(PLACES, "  ", "all"))).toHaveLength(5);
	expect(names(filterPlaces(PLACES, "head banger", "all"))).toEqual([
		"Snouter Chase",
	]);
	expect(names(filterPlaces(PLACES, "dragonling tier", "all"))).toEqual([
		"Scavengers",
	]);
	expect(names(filterPlaces(PLACES, "SQUARE", "dojo"))).toEqual([]);
	expect(names(filterPlaces(PLACES, "", "dojo"))).toEqual([
		"Jax Beat",
		"Snouter Chase",
	]);
});

test("kind counts feed the filter buttons", () => {
	expect(kindCounts(PLACES)).toEqual({ all: 5, dojo: 2, rift: 3 });
});

test("sorts by name, by hardest goal and by time limit", () => {
	expect(names(sortPlaces(PLACES.slice(0, 3), "name"))).toEqual([
		"Ceremonial Square",
		"Molten Score",
		"Scavengers",
	]);
	expect(names(sortPlaces(PLACES, "hardest"))).toEqual([
		"Molten Score",
		"Ceremonial Square",
		"Scavengers",
		"Snouter Chase",
		"Jax Beat",
	]);
	expect(names(sortPlaces(PLACES.slice(0, 3), "limit"))).toEqual([
		"Ceremonial Square",
		"Scavengers",
		"Molten Score",
	]);
});

test("rifts group by world and dojos by weapon, rifts first", () => {
	const sections = boardSections(PLACES, "name");
	expect(
		sections.map((section) => [
			section.kind,
			section.total,
			section.groups.map((group) => [
				group.by,
				group.label,
				names(group.places),
			]),
		])
	).toEqual([
		[
			"rift",
			3,
			[
				["World", "Cat", ["Molten Score"]],
				["World", "Dragonling", ["Ceremonial Square", "Scavengers"]],
			],
		],
		[
			"dojo",
			2,
			[
				["Weapon", "Head Banger", ["Snouter Chase"]],
				["Weapon", "Techno Fists", ["Jax Beat"]],
			],
		],
	]);
	expect(sections[0]?.groups[0]?.worldSlug).toBe("cat");
	expect(boardSections([], "name")).toEqual([]);
});

test("the line under a name says the time limit once", () => {
	const [square, , scavengers, jax] = PLACES;
	expect(square && placeSubline(square)).toBe("Time limit 3:00");
	expect(scavengers && placeSubline(scavengers)).toBe(
		"Tier 2, Time limit 3:00"
	);
	expect(jax && placeSubline({ ...jax, variant: "2 min" })).toBe(
		"Time limit 2:00"
	);
	expect(
		jax && placeSubline({ ...jax, variant: "Campaign 2, 2 min, Tier 3" })
	).toBe("Campaign 2, Tier 3, Time limit 2:00");
	expect(
		jax && placeSubline({ ...jax, timeLimit: undefined, variant: "2 min" })
	).toBe("2 min");
	expect(jax && placeSubline({ ...jax, timeLimit: undefined })).toBeUndefined();
});

test("the hero counts only the places that have goals", () => {
	expect(placesSummary(PLACES)).toBe("3 rifts and 2 dojos");
	expect(placesSummary(PLACES.slice(3, 4))).toBe("1 dojo");
	expect(placesSummary([])).toBe("");
});
