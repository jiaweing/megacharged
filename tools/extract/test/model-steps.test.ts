import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { ApkSource } from "../src/apk-source";
import type { DecoderTool } from "../src/models/decoder";
import type { ModelManifest } from "../src/models/manifest";
import { STILLS_CACHE_DIR } from "../src/stills/manifest";
import { parseConfig } from "../src/update/config";
import { StepRecorder } from "../src/update/measure";
import {
	type ModelStepDeps,
	modelToolsOf,
	runModelSteps,
} from "../src/update/model-steps";
import { tempDir } from "./helpers";
import {
	dataFolder,
	FILE_A,
	FILE_B,
	FILE_C,
	stubRenderer,
	VERSION,
} from "./still-fixtures";

/*
 * The update job's models and still steps (src/update/model-steps.ts): the
 * tools come from the environment all three or not at all, the still step
 * runs after the models step on the same data folder, and the stills cache
 * in the work folder means a later run draws only models whose file (its
 * content hash) changed. The models step and the browser are stand-ins.
 */

const TOOLS_ENV = {
	MOCODB_MODELS_DECODER: "decoder-checkout",
	MOCODB_MODELS_PYTHON: "venv/bin/python",
	MOCODB_STILLS_BROWSER: "chrome-headless-shell",
};

describe("model tool settings", () => {
	test("none set: the job runs without models and stills", () => {
		const config = parseConfig(["run"], {});
		expect(modelToolsOf(config)).toBeUndefined();
	});

	test("all set: the tools, and a stills cache in the work folder", () => {
		const work = tempDir();
		const config = parseConfig(["run"], {
			...TOOLS_ENV,
			MOCODB_UPDATE_WORK_DIR: work,
		});
		expect(modelToolsOf(config)).toEqual({
			browser: resolve("chrome-headless-shell"),
			decoder: {
				dir: resolve("decoder-checkout"),
				python: resolve("venv/bin/python"),
			},
			stillsCache: join(work, STILLS_CACHE_DIR),
		});
	});

	test("only some set: the job stops at the start and names what is missing", () => {
		expect(() =>
			parseConfig(["run"], {
				MOCODB_MODELS_DECODER: "decoder-checkout",
				MOCODB_MODELS_PYTHON: "venv/bin/python",
			})
		).toThrow("missing MOCODB_STILLS_BROWSER");
	});
});

/** An extracted data folder as the art step leaves it, without models yet. */
function extractedFolder(): string {
	const dir = tempDir();
	mkdirSync(join(dir, "localization"), { recursive: true });
	writeFileSync(join(dir, "localization", "en.json"), "{}");
	writeFileSync(
		join(dir, "manifest.json"),
		JSON.stringify({ gameVersion: VERSION })
	);
	return dir;
}

interface ModelCall {
	astcenc: string;
	decoder: DecoderTool;
	dir: string;
}

/** A models step that writes the given models into the data folder. */
function fakeModels(
	models: Record<string, [string, number]>,
	calls: ModelCall[]
): ModelStepDeps["extractModels"] {
	const made = dataFolder(models);
	return (_source, data, astcenc, decoder) => {
		calls.push({ astcenc, decoder, dir: data.dir });
		cpSync(join(made, "art"), join(data.dir, "art"), { recursive: true });
		return Promise.resolve(
			JSON.parse(
				readFileSync(join(data.dir, "art", "models.json"), "utf8")
			) as ModelManifest
		);
	};
}

const SOURCE = {} as ApkSource;

describe("models then stills in the update job", () => {
	test("a later run draws only the models whose file changed", async () => {
		const work = tempDir();
		const tools = modelToolsOf(
			parseConfig(["run"], { ...TOOLS_ENV, MOCODB_UPDATE_WORK_DIR: work })
		);
		if (!tools) {
			throw new Error("tools expected");
		}
		const stub = stubRenderer();
		const browsers: string[] = [];
		const calls: ModelCall[] = [];
		const run = async (models: Record<string, [string, number]>) => {
			const steps = new StepRecorder();
			const dataDir = extractedFolder();
			const result = await runModelSteps(
				SOURCE,
				dataDir,
				{ astcenc: "astcenc", log: () => undefined, steps, tools },
				{
					extractModels: fakeModels(models, calls),
					openRenderer: (browser) => {
						browsers.push(browser);
						return stub.open();
					},
				}
			);
			return { dataDir, result, steps: steps.steps.map((s) => s.name) };
		};

		const first = await run({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		expect(first.steps).toEqual(["models", "stills"]);
		expect(first.result.stills).toMatchObject({ drawn: 2, reused: 0 });
		expect(calls[0]).toEqual({
			astcenc: "astcenc",
			decoder: tools.decoder,
			dir: first.dataDir,
		});
		expect(browsers).toEqual([tools.browser]);

		// The next game version, same models: nothing drawn, no browser started.
		const second = await run({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		expect(second.result.stills).toMatchObject({ drawn: 0, reused: 2 });
		expect(browsers).toHaveLength(1);

		// One model changed (a new content hash): only it is drawn.
		const third = await run({ grub: [FILE_A, 10], warden: [FILE_C, 77] });
		expect(third.result.stills).toMatchObject({ drawn: 1, reused: 1 });
		expect(Object.keys(third.result.stills.manifest.stills).sort()).toEqual([
			FILE_A,
			FILE_C,
		]);
		expect(stub.counts.drawn).toBe(3);
	});
});
