import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { Document, type Node } from "@gltf-transform/core";
import type { Emitter } from "@mocodb/game-data/model-effects";
import sharp from "sharp";

import { emptyImage, type RgbaImage } from "../src/art/image";
import { dumpAssets } from "../src/models/asset-dump";
import { convertModel, modelIo } from "../src/models/convert";
import {
	addEffects,
	type ModelEffects,
	packSheet,
} from "../src/models/effects";

/*
 * Particle effects stored with a model, on a made-up rig with made-up
 * pictures and a made-up asset list.
 */

const SPARK: Emitter = {
	alpha: [[0, 1]],
	blend: "additive",
	color: [1, 1, 1],
	follow: true,
	lifetime: [1, 2],
	rate: 5,
	sheet: 0,
	size: [[0, 0.5]],
};

function filled(side: number, rgba: number[]): RgbaImage {
	const image = emptyImage(side, side);
	for (let at = 0; at < image.data.length; at += 4) {
		image.data.set(rgba, at);
	}
	return image;
}

async function effects(
	bone: string,
	emitters: Emitter[] = [SPARK]
): Promise<ModelEffects> {
	return {
		effects: [{ bone, emitters, name: "swirl" }],
		sheets: [await packSheet([filled(8, [255, 255, 255, 255])])],
	};
}

/**
 * A weapon of one coloured triangle on the bone "barrel", with the empty bone
 * "orb" two units above it (the game's up is z) and two bones "twin".
 */
function weapon(): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const triangle = (values: number[]) =>
		doc
			.createAccessor()
			.setType("VEC3")
			.setBuffer(buffer)
			.setArray(new Float32Array(values));
	const mesh = doc.createMesh().addPrimitive(
		doc
			.createPrimitive()
			.setAttribute("POSITION", triangle([0, 0, 0, 5, 0, 0, 0, 5, 1]))
			.setAttribute("COLOR_0", triangle([1, 0, 0, 0, 1, 0, 0, 0, 1]))
	);
	const barrel = doc.createNode("barrel").setMesh(mesh);
	barrel.addChild(doc.createNode("orb").setTranslation([0, 0, 2]));
	barrel.addChild(doc.createNode("twin")).addChild(doc.createNode("twin"));
	doc.createScene().addChild(barrel);
	return doc;
}

async function convert(input?: ModelEffects) {
	const io = await modelIo();
	const converted = await convertModel({
		...(input ? { effects: input } : {}),
		readTexture: () => {
			throw new Error("the weapon has no textures");
		},
		rig: await io.writeBinary(weapon()),
	});
	return { converted, doc: await io.readBinary(converted.bytes) };
}

const effectNodes = (doc: Document): Node[] =>
	doc
		.getRoot()
		.listNodes()
		.filter((node) => node.getExtras().gameEffect);

describe("effects stored with a model", () => {
	for (const [bone, height] of [
		["orb", 2],
		["barrel", 0],
	] as const) {
		test(`the effect sits on its bone ${bone} in the finished file`, async () => {
			const input = await effects(bone);
			const { converted, doc } = await convert(input);
			expect(converted.notCarried).toEqual([]);
			const [node, ...more] = effectNodes(doc);
			expect(more).toEqual([]);
			expect(node?.getExtras()).toEqual({ gameEffect: { emitters: [SPARK] } });
			// Upright and at the bone's own size, however the mesh was packed.
			for (const [axis, value] of [0, height, 0].entries()) {
				expect(node?.getWorldTranslation()[axis]).toBeCloseTo(value, 5);
				expect(node?.getWorldScale()[axis]).toBeCloseTo(1, 5);
			}
			expect(doc.getRoot().listScenes()[0]?.getExtras()).toEqual({
				gameEffects: { sheets: input.sheets, version: 1 },
			});
		});
	}

	test("a model without effects carries no trace of them", async () => {
		const { converted, doc } = await convert();
		expect(converted.notCarried).toEqual([]);
		expect(effectNodes(doc)).toEqual([]);
		expect(doc.getRoot().listScenes()[0]?.getExtras()).toEqual({});
		// Empty bones are still left out.
		expect(
			doc
				.getRoot()
				.listNodes()
				.some((node) => node.getName() === "orb")
		).toBe(false);
	});

	test("what cannot be placed or read is left out and noted", async () => {
		const missing = weapon();
		expect(addEffects(missing, await effects("eyes"))).toEqual([
			"effect swirl: no bone eyes",
		]);
		expect(effectNodes(missing)).toEqual([]);
		expect(missing.getRoot().listScenes()[0]?.getExtras()).toEqual({});

		expect(addEffects(weapon(), await effects("twin"))).toEqual([
			"effect swirl: more than one bone twin",
		]);

		const partly = weapon();
		expect(
			addEffects(partly, await effects("orb", [{ ...SPARK, rate: -1 }, SPARK]))
		).toEqual(["effect swirl: emitter 0 has no usable rate"]);
		expect(effectNodes(partly)[0]?.getExtras()).toEqual({
			gameEffect: { emitters: [SPARK] },
		});
	});
});

describe("effect pictures", () => {
	test("frames lie left to right, top row first", async () => {
		const colours = [
			[255, 0, 0, 255],
			[0, 255, 0, 255],
			[0, 0, 255, 255],
		];
		const sheet = await packSheet(colours.map((rgba) => filled(256, rgba)));
		expect(sheet).toMatchObject({
			columns: 2,
			frames: 3,
			height: 128,
			width: 128,
		});
		const { data, info } = await sharp(Buffer.from(sheet.webp, "base64"))
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		expect([info.width, info.height]).toEqual([256, 256]);
		for (const [index, [x, y]] of [
			[64, 64],
			[192, 64],
			[64, 192],
		].entries()) {
			const at = ((y ?? 0) * info.width + (x ?? 0)) * 4;
			const strongest = [0, 1, 2].filter(
				(part) => (data[at + part] ?? 0) > 200
			);
			expect(strongest).toEqual([index]);
		}
		// The unused last cell is clear.
		expect(data[(192 * info.width + 192) * 4 + 3]).toBe(0);
	});

	test("frames of another size, or none, are refused", async () => {
		const pixel = [1, 2, 3, 255];
		await expect(
			packSheet([filled(8, pixel), filled(4, pixel)])
		).rejects.toThrow("differ in size");
		await expect(packSheet([])).rejects.toThrow("no frames");
	});
});

describe("the asset dump", () => {
	const uuid = (digit: string) =>
		[8, 4, 4, 4, 12].map((length) => digit.repeat(length)).join("-");
	const raw = (digit: string) =>
		new Uint8Array(16).fill(Number.parseInt(digit.repeat(2), 16));

	function assetList(rows: [digit: string, type: string, data?: string][]) {
		const db = new Database(":memory:");
		db.run(
			"CREATE TABLE meta(path TEXT, assetFilename TEXT, assetType TEXT, uuid TEXT)"
		);
		db.run("CREATE TABLE asset(path TEXT, data BLOB)");
		for (const [digit, type, data] of rows) {
			db.run("INSERT INTO meta VALUES (?, ?, ?, ?)", [
				`p/${digit}`,
				`f/${digit}`,
				type,
				uuid(digit),
			]);
			if (data) {
				db.run("INSERT INTO asset VALUES (?, ?)", [`p/${digit}`, data]);
			}
		}
		const list = db.serialize();
		db.close();
		return list;
	}

	test("follows ids from the prefab on, past what the models step reads", () => {
		const list = assetList([
			["a", "SCW", "rig"],
			["b", "MadeUpEffect", JSON.stringify({ made: [uuid("c")] })],
			["c", "MadeUpEmitter", JSON.stringify({ back: uuid("b") })],
			["d", "MadeUpEffect", "{}"],
			["e", "MadeUpPicture"],
		]);
		const prefab = new Uint8Array([
			7,
			...raw("a"),
			9,
			9,
			...raw("b"),
			...raw("e"),
		]);
		const found = dumpAssets(list, new Map([["pf_made_up", prefab]]));
		expect([...found.keys()].sort()).toEqual(
			["b", "c", "e"].map((digit) => digit.repeat(32))
		);
		const effect = found.get("b".repeat(32));
		expect(effect).toMatchObject({ file: "f/b", type: "MadeUpEffect" });
		expect(effect?.namedBy).toEqual(["pf_made_up", "c".repeat(32)]);
		expect(new TextDecoder().decode(effect?.data)).toContain(uuid("c"));
		expect(found.get("e".repeat(32))).toEqual({
			file: "f/e",
			namedBy: ["pf_made_up"],
			type: "MadeUpPicture",
		});
	});

	test("an effect's own rig comes along, and files stand in for missing data", () => {
		const list = assetList([
			["a", "SCW", "rig"],
			["b", "MadeUpEffect"],
			["c", "SCW"],
		]);
		const prefab = new Uint8Array([...raw("a"), ...raw("b")]);
		const found = dumpAssets(list, new Map([["pf_made_up", prefab]]), (file) =>
			file === "f/b" ? raw("c") : undefined
		);
		expect([...found.keys()].sort()).toEqual(
			["b", "c"].map((digit) => digit.repeat(32))
		);
		expect(found.get("b".repeat(32))?.data).toEqual(raw("c"));
		expect(found.get("c".repeat(32))?.data).toBeUndefined();
	});
});
