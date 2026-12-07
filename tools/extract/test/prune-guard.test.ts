import { describe, expect, test } from "bun:test";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
	assertPruneSafe,
	planArtPrune,
	pruneArtFiles,
	removeArtFiles,
} from "../src/import/art-store";
import { tempDir } from "./helpers";

/* Made-up file names shaped like the art step's output. */
function artName(index: number): string {
	return `${index.toString(16).padStart(20, "0")}.webp`;
}

function servedFolder(count: number): { files: string[]; target: string } {
	const target = tempDir();
	const files = Array.from({ length: count }, (_, i) => artName(i));
	for (const file of files) {
		writeFileSync(join(target, file), file);
	}
	writeFileSync(join(target, "notes.txt"), "not ours");
	return { files, target };
}

describe("art prune guard", () => {
	test("the plan counts only files named like ours", () => {
		const { files, target } = servedFolder(30);
		const plan = planArtPrune(target, new Set(files.slice(3)));
		expect(plan.ours).toBe(30);
		expect(plan.remove.sort()).toEqual(files.slice(0, 3).sort());
	});

	test("a missing served folder plans nothing", () => {
		expect(planArtPrune(join(tempDir(), "absent"), new Set())).toEqual({
			ours: 0,
			remove: [],
		});
	});

	test("a few files, or up to a tenth, are removed without the flag", () => {
		const { files, target } = servedFolder(100);
		expect(pruneArtFiles(target, new Set(files.slice(10)))).toBe(10);
		expect(readdirSync(target)).toHaveLength(91);
		const small = servedFolder(8);
		expect(pruneArtFiles(small.target, new Set(small.files.slice(5)))).toBe(5);
	});

	test("a removal over the limit is refused and deletes nothing", () => {
		const { files, target } = servedFolder(100);
		expect(() => pruneArtFiles(target, new Set(files.slice(11)))).toThrow(
			"the import would remove 11 of 100 art files (limit 10)"
		);
		/* An empty manifest keeps nothing: every file would go. */
		expect(() => pruneArtFiles(target, new Set())).toThrow(
			"--allow-large-prune"
		);
		expect(readdirSync(target)).toHaveLength(101);
	});

	test("--allow-large-prune lets a large removal go ahead", () => {
		const { target } = servedFolder(40);
		expect(pruneArtFiles(target, new Set(), true)).toBe(40);
		expect(readdirSync(target)).toEqual(["notes.txt"]);
	});

	test("the checked plan is what gets removed", () => {
		const { files, target } = servedFolder(20);
		const plan = planArtPrune(target, new Set(files.slice(2)));
		assertPruneSafe(plan, false);
		expect(removeArtFiles(target, plan)).toBe(2);
		expect(readdirSync(target)).toHaveLength(19);
	});
});
