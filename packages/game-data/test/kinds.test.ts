import { expect, test } from "bun:test";

import {
	ENTITY_KINDS,
	isSceneKind,
	KIND_INFO,
	kindFromPath,
	lineageId,
	SCENE_KINDS,
} from "../src/kinds";

test("dojo is a kind with its own page path", () => {
	expect(ENTITY_KINDS).toContain("dojo");
	expect(KIND_INFO.dojo).toEqual({
		label: "Dojo",
		path: "dojos",
		plural: "Dojos",
	});
	expect(kindFromPath("dojos")).toBe("dojo");
	expect(kindFromPath("rifts")).toBe("rift");
});

test("areas, rifts and dojos are the scene kinds", () => {
	expect([...SCENE_KINDS]).toEqual(["area", "rift", "dojo"]);
	expect(isSceneKind("dojo")).toBe(true);
	expect(isSceneKind("monster")).toBe(false);
});

test("a scene keeps its lineage id across scene kinds; other kinds do not share", () => {
	expect(lineageId({ key: "W00_SOLO_DG01", kind: "rift" })).toBe(
		lineageId({ key: "W00_SOLO_DG01", kind: "dojo" })
	);
	expect(lineageId({ key: "Sword", kind: "weapon" })).toBe("weapon:Sword");
	expect(lineageId({ key: "x", kind: "monster" })).not.toBe(
		lineageId({ key: "x", kind: "boss" })
	);
});
