import { describe, expect, test } from "bun:test";
import type { EntitySummary } from "@mocodb/game-data/api";

import {
	BARE,
	BOB,
	ICON_ONLY,
	OVERLORD,
} from "@/components/records/records-fixtures";

import { FACES, kindFaces } from "./faces";

const boss = (
	name: string,
	damage: number,
	base: EntitySummary = BOB
): EntitySummary => ({
	...base,
	key: name,
	name,
	slug: name.toLowerCase().replaceAll(" ", "-"),
	stats: [{ label: "Damage per hit", source: "skills.Damage", value: damage }],
	still: base.still && {
		...base.still,
		urls: {
			"1x": `/api/art/still/boss/${name}/1x.webp`,
			"2x": `/api/art/still/boss/${name}/2x.webp`,
		},
	},
});

describe("the pictures of a browse tile", () => {
	test("shows the strongest records' 3D stills, a few of them", () => {
		const faces = kindFaces("boss", [
			boss("Weak", 100),
			boss("Strong", 9000),
			boss("Middle", 5000),
			boss("Tough", 7000),
			ICON_ONLY,
		]);
		expect(faces).toHaveLength(FACES);
		expect(faces.map((face) => face.name)).toEqual([
			"Strong",
			"Tough",
			"Middle",
		]);
		expect(faces.every((face) => face.still)).toBe(true);
		expect(faces[0]?.srcSet).toContain("2x.webp");
	});

	test("shows a creature once, not beside its chaos variant", () => {
		const faces = kindFaces("boss", [
			boss("Chaos Papa", 9000),
			boss("Papa", 8000),
			boss("Smasher", 7000),
			boss("Glutton", 6000),
		]);
		expect(faces.map((face) => face.name)).toEqual([
			"Chaos Papa",
			"Smasher",
			"Glutton",
		]);
	});

	test("with too few stills, any of the kind's art", () => {
		const faces = kindFaces("boss", [OVERLORD, ICON_ONLY, BARE]);
		expect(faces.map((face) => face.name)).toEqual(["Overlord", "Alarm Bell"]);
		expect(faces[1]?.still).toBe(false);
	});

	test("a place shows one map cover across the tile", () => {
		const area = (name: string): EntitySummary =>
			({
				coverUrl: `/api/art/cover/area/${name}/640.webp`,
				key: name,
				kind: "area",
				name,
				slug: name,
				stats: [],
			}) as EntitySummary;
		const faces = kindFaces("area", [area("ruins"), area("gardens")]);
		expect(faces).toHaveLength(1);
		expect(faces[0]?.wide).toBe(true);
		expect(faces[0]?.src).toContain("/api/art/cover/area/ruins/640.webp");
	});

	test("a kind with no art has no pictures: its tile shows the kind's sign", () => {
		expect(kindFaces("boss", [BARE])).toEqual([]);
		expect(kindFaces("questline", [])).toEqual([]);
	});
});
