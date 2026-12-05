/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	CHUNK_RELOAD_KEY,
	CHUNK_SETTLE_MS,
	type ChunkEvent,
	chunkReloadScript,
	installChunkReload,
	type ReloadEnv,
} from "./chunk-reload";

/* A stand-in window: listeners, timers and storage are held in plain fields. */

interface FakeWindow extends ReloadEnv {
	fire: (type: string, event?: ChunkEvent) => void;
	reloads: number;
	runTimers: () => void;
	store: Map<string, string>;
	timers: { handler: () => void; ms: number }[];
}

function fakeWindow(
	store = new Map<string, string>(),
	readyState = "loading"
): FakeWindow {
	const listeners = new Map<string, ((event: ChunkEvent) => void)[]>();
	const env: FakeWindow = {
		addEventListener: (type, listener) => {
			listeners.set(type, [...(listeners.get(type) ?? []), listener]);
		},
		document: { readyState },
		fire: (type, event = {}) => {
			for (const listener of listeners.get(type) ?? []) {
				listener(event);
			}
		},
		location: {
			reload: () => {
				env.reloads += 1;
			},
		},
		reloads: 0,
		runTimers: () => {
			for (const timer of env.timers.splice(0)) {
				timer.handler();
			}
		},
		sessionStorage: {
			getItem: (key) => store.get(key) ?? null,
			removeItem: (key) => {
				store.delete(key);
			},
			setItem: (key, value) => {
				store.set(key, value);
			},
		},
		setTimeout: (handler, ms) => env.timers.push({ handler, ms }),
		store,
		timers: [],
	};
	return env;
}

const install = (env: FakeWindow) =>
	installChunkReload(CHUNK_RELOAD_KEY, CHUNK_SETTLE_MS, env);

const CHUNK_SCRIPT: ChunkEvent = {
	target: {
		src: "https://site.example/_next/static/chunks/a1b2.js",
		tagName: "SCRIPT",
	},
};

describe("reload on a failed chunk", () => {
	test("a failed chunk script reloads the page once", () => {
		const env = fakeWindow();
		install(env);
		env.fire("error", CHUNK_SCRIPT);
		expect(env.reloads).toBe(1);
		expect(env.store.has(CHUNK_RELOAD_KEY)).toBe(true);
		/* A second failure in the same page life does not reload again. */
		env.fire("error", CHUNK_SCRIPT);
		expect(env.reloads).toBe(1);
	});

	test("a failure right after the reload does not loop", () => {
		const store = new Map<string, string>();
		const before = fakeWindow(store);
		install(before);
		before.fire("error", CHUNK_SCRIPT);
		expect(before.reloads).toBe(1);

		/* The reloaded page: same tab, so the same sessionStorage. */
		const after = fakeWindow(store);
		install(after);
		after.fire("error", CHUNK_SCRIPT);
		after.fire("unhandledrejection", { reason: { name: "ChunkLoadError" } });
		expect(after.reloads).toBe(0);
		/* The flag stays, also after the page has loaded and the wait is over. */
		after.fire("load");
		after.runTimers();
		expect(store.has(CHUNK_RELOAD_KEY)).toBe(true);
	});

	test("a clean load clears the flag, so a later ship can reload again", () => {
		const store = new Map([[CHUNK_RELOAD_KEY, "1"]]);
		const env = fakeWindow(store);
		install(env);
		expect(env.timers).toHaveLength(0);
		env.fire("load");
		expect(env.timers.map((timer) => timer.ms)).toEqual([CHUNK_SETTLE_MS]);
		/* Not cleared before the wait is over. */
		expect(store.has(CHUNK_RELOAD_KEY)).toBe(true);
		env.runTimers();
		expect(store.has(CHUNK_RELOAD_KEY)).toBe(false);
		env.fire("error", CHUNK_SCRIPT);
		expect(env.reloads).toBe(1);
	});

	test("a page that is already loaded starts the wait at once", () => {
		const env = fakeWindow(new Map([[CHUNK_RELOAD_KEY, "1"]]), "complete");
		install(env);
		env.runTimers();
		expect(env.store.has(CHUNK_RELOAD_KEY)).toBe(false);
	});

	test("chunk failures are known by element, error name and message", () => {
		const failures: [string, ChunkEvent][] = [
			[
				"error",
				{
					target: {
						href: "/_next/static/css/9881.css",
						rel: "stylesheet",
						tagName: "LINK",
					},
				},
			],
			["error", { error: { name: "ChunkLoadError" } }],
			["error", { message: "Loading chunk 418 failed." }],
			[
				"unhandledrejection",
				{
					reason: { message: "Failed to load chunk /_next/static/chunks/x.js" },
				},
			],
			[
				"unhandledrejection",
				{
					reason: {
						message:
							"Failed to fetch dynamically imported module: https://site.example/_next/static/chunks/y.js",
					},
				},
			],
			[
				"unhandledrejection",
				{ reason: { message: "Importing a module script failed." } },
			],
		];
		for (const [type, event] of failures) {
			const env = fakeWindow();
			install(env);
			env.fire(type, event);
			expect({ event, reloads: env.reloads }).toEqual({ event, reloads: 1 });
		}
	});

	test("other errors never reload the page", () => {
		const others: [string, ChunkEvent][] = [
			[
				"error",
				{ target: { src: "/api/art/icon/weapon/x/96.webp", tagName: "IMG" } },
			],
			[
				"error",
				{
					target: { src: "https://other.example/widget.js", tagName: "SCRIPT" },
				},
			],
			[
				"error",
				{
					target: {
						href: "/_next/static/media/font.woff2",
						rel: "preload",
						tagName: "LINK",
					},
				},
			],
			[
				"error",
				{ error: { message: "x is not a function", name: "TypeError" } },
			],
			["unhandledrejection", { reason: { message: "Failed to fetch" } }],
			["unhandledrejection", { reason: null }],
			["error", {}],
		];
		for (const [type, event] of others) {
			const env = fakeWindow();
			install(env);
			env.fire(type, event);
			expect({ event, reloads: env.reloads }).toEqual({ event, reloads: 0 });
			expect(env.store.size).toBe(0);
		}
	});

	test("without sessionStorage there is no reload, since a loop could not be stopped", () => {
		const env = fakeWindow();
		const blocked = () => {
			throw new Error("storage is blocked");
		};
		env.sessionStorage = {
			getItem: blocked,
			removeItem: blocked,
			setItem: blocked,
		};
		install(env);
		env.fire("error", CHUNK_SCRIPT);
		env.fire("load");
		env.runTimers();
		expect(env.reloads).toBe(0);
	});
});

describe("the inline script", () => {
	test("runs on its own text, with nothing from the module around it", () => {
		const env = fakeWindow();
		/* Only `window` exists for the script, as in a page before any chunk. */
		new Function("window", chunkReloadScript())(env);
		env.fire("error", CHUNK_SCRIPT);
		env.fire("error", CHUNK_SCRIPT);
		expect(env.reloads).toBe(1);
		expect(env.store.get(CHUNK_RELOAD_KEY)).toBe("1");
		/* Nothing in it can end the script element early. */
		expect(chunkReloadScript()).not.toContain("</");
	});
});
