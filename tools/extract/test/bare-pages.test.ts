import { describe, expect, test } from "bun:test";
import { EMPTY_DOJO_RULE, emptyDojo } from "../src/import/areas";
import { linkEntityArt, modelOf } from "../src/import/art-links";
import type { ModelEntry, ModelManifest } from "../src/models/manifest";
import { draft, manifestFor, picture, writeData } from "./art-link-fixtures";
import { modelFile } from "./helpers";

/*
 * No released page without a picture (13 Dec 2026, 14.4.0):
 * - the invasion portals (Kitty Portal, Mega Invasion Portal, the Royal Bug,
 *   Dragonling and Kuza Cat world portals, the Invasion Alert! event) use the
 *   game's "invasionportal" prefab, an effect with no mesh: its model is
 *   empty, so they get no 3D model and the map's portal glyph instead;
 * - the MocoGym world (the dojos' world) gets the dojo loading screen;
 * - weapon dojos with nothing to fight (Technofists3, Vibestaff4) are hidden.
 */

const entry = (label: string, triangles: number): ModelEntry => ({
	animated: false,
	bytes: 10,
	file: modelFile(label),
	from: [],
	graphTextures: 0,
	size: [1, 1, 1],
	textures: 1,
	triangles,
});

const models: ModelManifest = {
	characters: {
		Grub: "grub",
		KittyPortal: "invasionportal",
		PortalWithBody: "invasionportal",
	},
	createdAt: "",
	failures: [],
	gameVersion: "1.0.0",
	gear: {},
	models: {
		grub: entry("grub", 900),
		invasionportal: entry("invasionportal", 0),
	},
	tools: {},
	unresolved: [],
};

const manifest = () => {
	const art = manifestFor();
	const sprite = (role: "cover" | "ui", id: string, name: string) => {
		art.sprites[`${role}:${id}`] = { ...picture(name), id, role };
	};
	sprite("ui", "ui.sc#icon_map_event_invasion_portals", "portal");
	sprite("cover", "loading_screens.sc#loading_screen_dojo_01", "dojo");
	return art;
};

describe("empty models", () => {
	test("a model with no triangles is never linked", () => {
		const portal = draft("boss", "KittyPortalBoss", {
			spawns: [],
			variants: [{ character: "KittyPortal" }],
		});
		expect(modelOf(models, portal)).toBeUndefined();
	});

	test("the next character's real model is used instead", () => {
		const both = draft("monster", "Both", {
			spawns: [],
			variants: [{ character: "KittyPortal" }, { character: "Grub" }],
		});
		expect(modelOf(models, both)?.file).toBe(modelFile("grub"));
	});
});

describe("portal and dojo world pictures", () => {
	const data = writeData();
	const entities = [
		draft("boss", "KittyPortalBoss", {
			spawns: [],
			variants: [{ character: "KittyPortal" }],
		}),
		draft("event", "InvasionAlert", { character: "KittyPortal", spawns: [] }),
		draft("monster", "Grub", {
			spawns: [],
			variants: [{ character: "Grub" }],
		}),
		draft("world", "MocoGym", { areas: [] }),
	];
	linkEntityArt(data, manifest(), entities, models);
	const art = (key: string) => entities.find((e) => e.key === key)?.art;

	test("portal records get the map's portal glyph and no model", () => {
		for (const key of ["KittyPortalBoss", "InvasionAlert"]) {
			expect(art(key)).toEqual({ icon: picture("portal") });
		}
	});

	test("a record with its own icon keeps it", () => {
		expect(art("Grub")).toEqual({
			icon: picture("horn"),
			model: { animated: false, bytes: 10, file: modelFile("grub") },
		});
	});

	test("the dojos' world gets the dojo loading screen", () => {
		expect(art("MocoGym")).toEqual({ cover: picture("dojo") });
	});
});

describe("dojos with nothing to fight", () => {
	const released = { released: true, rule: "battle_scenes flags" };
	test("are hidden", () => {
		expect(emptyDojo({ kind: "dojo", release: released }, 0)).toBe(true);
		expect(EMPTY_DOJO_RULE).toStartWith("hidden:");
	});

	test("dojos with a foe, other scenes and allowlisted dojos stay", () => {
		expect(emptyDojo({ kind: "dojo", release: released }, 3)).toBe(false);
		expect(emptyDojo({ kind: "rift", release: released }, 0)).toBe(false);
		expect(
			emptyDojo(
				{
					kind: "dojo",
					release: { released: true, rule: "release allowlist" },
				},
				0
			)
		).toBe(false);
	});
});
