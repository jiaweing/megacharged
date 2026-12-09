import { describe, expect, test } from "bun:test";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
	assertPruneSafe,
	describePrune,
	planArtPrune,
	pruneArtFiles,
	removeArtFiles,
} from "../src/import/art-store";
import { tempDir } from "./helpers";

/* Made-up file names shaped like the art and models steps' output. */
function hashName(index: number, ext: "glb" | "webp"): string {
	return `${index.toString(16).padStart(20, "0")}.${ext}`;
}

interface Served {
	models: string[];
	pictures: string[];
	target: string;
}

/** A served folder with this many pictures and models, plus a file not ours. */
function servedFolder(pictureCount: number, modelCount = 0): Served {
	const target = tempDir();
	const pictures = Array.from({ length: pictureCount }, (_, i) =>
		hashName(i, "webp")
	);
	const models = Array.from({ length: modelCount }, (_, i) =>
		hashName(i, "glb")
	);
	for (const file of [...pictures, ...models]) {
		writeFileSync(join(target, file), file);
	}
	writeFileSync(join(target, "notes.txt"), "not ours");
	return { models, pictures, target };
}

const count = (target: string) => readdirSync(target).length;

describe("art prune guard", () => {
	test("the plan counts pictures and models apart, and only files named like ours", () => {
		const { models, pictures, target } = servedFolder(30, 10);
		const plan = planArtPrune(
			target,
			new Set([...pictures.slice(3), ...models.slice(1)])
		);
		expect(plan.pictures.ours).toBe(30);
		expect(plan.pictures.remove.sort()).toEqual(pictures.slice(0, 3).sort());
		expect(plan.models).toEqual({ ours: 10, remove: [models[0] as string] });
		expect(describePrune(plan)).toBe(
			"pictures to remove: 3 of 30, models to remove: 1 of 10"
		);
	});

	test("a missing served folder plans nothing", () => {
		expect(planArtPrune(join(tempDir(), "absent"), new Set())).toEqual({
			models: { ours: 0, remove: [] },
			pictures: { ours: 0, remove: [] },
		});
	});

	test("a few files, or up to a tenth of each kind, are removed without the flag", () => {
		const big = servedFolder(2000);
		expect(pruneArtFiles(big.target, new Set(big.pictures.slice(100)))).toBe(
			100
		);
		expect(count(big.target)).toBe(1901);
		const small = servedFolder(8, 8);
		const keep = new Set([
			...small.pictures.slice(5),
			...small.models.slice(5),
		]);
		expect(pruneArtFiles(small.target, keep)).toBe(10);
	});

	test("an empty models list is refused even when models are a small share of all files", () => {
		const { pictures, target } = servedFolder(2000, 150);
		expect(() => pruneArtFiles(target, new Set(pictures))).toThrow(
			"the import would remove 150 of 150 models (limit 15)"
		);
		expect(count(target)).toBe(2151);
	});

	test("a half-failed models list is refused", () => {
		const { models, pictures, target } = servedFolder(2000, 150);
		const keep = new Set([...pictures, ...models.slice(20)]);
		expect(() => pruneArtFiles(target, keep)).toThrow(
			"the import would remove 20 of 150 models (limit 15)"
		);
		expect(count(target)).toBe(2151);
	});

	test("too many pictures are refused and nothing is deleted", () => {
		const { models, pictures, target } = servedFolder(100, 10);
		const keep = new Set([...pictures.slice(11), ...models]);
		expect(() => pruneArtFiles(target, keep)).toThrow(
			"the import would remove 11 of 100 pictures (limit 10)"
		);
		/* An empty manifest keeps nothing: every file would go. */
		expect(() => pruneArtFiles(target, new Set())).toThrow(
			"--allow-large-prune"
		);
		expect(count(target)).toBe(111);
	});

	test("--allow-large-prune lets a large removal of either kind go ahead", () => {
		const { target } = servedFolder(40, 12);
		expect(pruneArtFiles(target, new Set(), true)).toBe(52);
		expect(readdirSync(target)).toEqual(["notes.txt"]);
	});

	test("the checked plan is what gets removed", () => {
		const { models, pictures, target } = servedFolder(20, 20);
		const plan = planArtPrune(
			target,
			new Set([...pictures.slice(2), ...models.slice(1)])
		);
		assertPruneSafe(plan, false);
		expect(removeArtFiles(target, plan)).toBe(3);
		expect(count(target)).toBe(38);
	});

	test("a plan naming anything but a served file name removes nothing", () => {
		const { pictures, target } = servedFolder(4);
		const plan = planArtPrune(target, new Set(pictures.slice(1)));
		plan.models.remove.push("notes.txt", "../outside.webp");
		expect(() => removeArtFiles(target, plan)).toThrow(
			'art file name refused: "notes.txt", "../outside.webp" (a file is removed only under a content hash plus .webp or .glb)'
		);
		expect(count(target)).toBe(5);
	});
});
