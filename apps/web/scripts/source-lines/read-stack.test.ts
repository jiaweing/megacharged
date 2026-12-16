/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { mapsIn, plainName, readStack, sourcePath } from "./read-stack";

const HOST = "https://megacharged.example/_next/static/chunks";

/* Column 5 of the script's one line is line 2, column 3 of pin.tsx. */
const MAP = {
	file: "app/page-0123456789abcdef.js",
	mappings: "AAAA,IACE",
	names: [],
	sources: ["webpack://_N_E/./src/components/pin.tsx?1a2b"],
	sourcesContent: ["const pin = () => {\n  throw broken;\n};"],
	version: 3,
};

const withMaps = (run: (folder: string) => void) => {
	const folder = mkdtempSync(join(tmpdir(), "source-lines-"));
	try {
		mkdirSync(join(folder, "chunks/app/[slug]"), { recursive: true });
		writeFileSync(
			join(folder, "chunks/app/[slug]/page-0123456789abcdef.js.map"),
			JSON.stringify(MAP)
		);
		run(folder);
	} finally {
		rmSync(folder, { recursive: true });
	}
};

const READ = [
	"apps/web/src/components/pin.tsx:2:3",
	"        1 | const pin = () => {",
	"  >     2 |   throw broken;",
	"        3 | };",
].join("\n");

describe("read-stack", () => {
	test("a frame of the live script reads as its source lines, whatever hash its name has", () => {
		withMaps((folder) => {
			const stack = `TypeError: broken\n    at i (${HOST}/app/%5Bslug%5D/page-fedcba9876543210.js:1:5)`;
			expect(readStack(stack, mapsIn(folder))).toBe(
				`TypeError: broken\n    at i ${READ}`
			);
		});
	});

	test("reads Safari and Firefox frames and a whole log line", () => {
		withMaps((folder) => {
			const stack = `i@${HOST}/app/[slug]/page-fedcba9876543210.js:1:5`;
			const line = JSON.stringify({ kind: "client-error", stack });
			for (const input of [stack, line, `web | ${line}\n`]) {
				expect(readStack(input, mapsIn(folder))).toBe(`i ${READ}`);
			}
		});
	});

	test("leaves what it has no map for as it was", () => {
		withMaps((folder) => {
			const frame = `    at e (${HOST}/99-fedcba9876543210.js:1:5)`;
			expect(readStack(`${frame}\n    at native`, mapsIn(folder))).toBe(
				`${frame}   (no source map)\n    at native`
			);
		});
	});

	test("names lose their content hash only", () => {
		expect(plainName("chunks/1230-fd811cb285a4711a.js")).toBe("chunks/1230.js");
		expect(plainName("chunks/2581.24c79291552336de.js")).toBe("chunks/2581.js");
		expect(plainName("chunks/37ea76ef-26fd0150b97685f0.js")).toBe(
			"chunks/37ea76ef.js"
		);
	});

	test("sources read as paths from the repo's root", () => {
		expect(sourcePath("webpack://_N_E/./src/lib/trail.ts?9f")).toBe(
			"apps/web/src/lib/trail.ts"
		);
		expect(sourcePath("webpack://_N_E/../../packages/ui/src/a.tsx")).toBe(
			"packages/ui/src/a.tsx"
		);
	});
});
