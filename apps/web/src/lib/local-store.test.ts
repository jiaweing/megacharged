import { describe, expect, test } from "bun:test";
import {
	type KeyValueStorage,
	type LocalStoreOptions,
	localStore,
	storageKey,
} from "./local-store";
import { DEFAULT_SETTINGS, parseFound, parseSettings } from "./map/found";

const NAME = "test.found";
const KEY = "megacharged.test.found.v1";
const FORMER = "megacharged.test.found";

/** A browser storage in memory; `broken` makes every call throw, like a switched off one. */
const memoryStorage = () => {
	const items = new Map<string, string>();
	let broken = false;
	const guard = () => {
		if (broken) {
			throw new Error("storage is switched off");
		}
	};
	const storage: KeyValueStorage = {
		getItem: (key) => {
			guard();
			return items.get(key) ?? null;
		},
		removeItem: (key) => {
			guard();
			items.delete(key);
		},
		setItem: (key, value) => {
			guard();
			items.set(key, value);
		},
	};
	return {
		breakIt: () => {
			broken = true;
		},
		items,
		storage,
	};
};

/** A storage event as another tab sends it. */
const storageEvent = (key: string | null) =>
	Object.assign(new Event("storage"), { key });

const foundStore = (
	memory: ReturnType<typeof memoryStorage>,
	events = new EventTarget()
) =>
	localStore({
		events: () => events,
		formerKeys: [FORMER],
		keep: (marks: string[]) => marks.length > 0,
		name: NAME,
		parse: parseFound,
		storage: () => memory.storage,
		version: 1,
	});

describe("localStore", () => {
	test("a value lives under the site prefix, its name and its version", () => {
		expect(storageKey("map.found", 1)).toBe("megacharged.map.found.v1");
		expect(foundStore(memoryStorage()).key).toBe(KEY);
	});

	test("what an earlier build kept under the old key is moved to the versioned one", () => {
		const memory = memoryStorage();
		memory.items.set(FORMER, '["shroom|chest-1"]');
		expect(foundStore(memory).read()).toEqual(["shroom|chest-1"]);
		expect(memory.items.get(KEY)).toBe('["shroom|chest-1"]');
		expect(memory.items.has(FORMER)).toBe(false);
	});

	test("the versioned key wins over an old key, which is then left alone", () => {
		const memory = memoryStorage();
		memory.items.set(KEY, '["new"]');
		memory.items.set(FORMER, '["old"]');
		expect(foundStore(memory).read()).toEqual(["new"]);
		expect(memory.items.get(FORMER)).toBe('["old"]');
	});

	test("a write before any read drops the old key, so it never comes back", () => {
		const memory = memoryStorage();
		memory.items.set(FORMER, '["old"]');
		foundStore(memory).write([]);
		expect(memory.items.has(FORMER)).toBe(false);
		expect(foundStore(memory).read()).toEqual([]);
	});

	test("another version's text is not read as this one", () => {
		const memory = memoryStorage();
		memory.items.set(storageKey(NAME, 2), '["from a later build"]');
		expect(foundStore(memory).read()).toEqual([]);
	});

	test("nothing stored reads as the parsed empty value", () => {
		const memory = memoryStorage();
		expect(foundStore(memory).read()).toEqual([]);
	});

	test("a written value is kept as JSON and read back after a reload", () => {
		const memory = memoryStorage();
		foundStore(memory).write(["shroom|chest-1"]);
		expect(memory.items.get(KEY)).toBe('["shroom|chest-1"]');
		// A reload is a new store over the same storage.
		expect(foundStore(memory).read()).toEqual(["shroom|chest-1"]);
	});

	test("a value not worth keeping is taken out of storage", () => {
		const memory = memoryStorage();
		const store = foundStore(memory);
		store.write(["shroom|chest-1"]);
		store.write([]);
		expect(memory.items.has(KEY)).toBe(false);
		expect(store.read()).toEqual([]);
	});

	test("reads give the same object until the stored text changes", () => {
		const memory = memoryStorage();
		memory.items.set(KEY, '["a"]');
		const store = foundStore(memory);
		const first = store.read();
		expect(store.read()).toBe(first);
		memory.items.set(KEY, '["a","b"]');
		expect(store.read()).toEqual(["a", "b"]);
		expect(store.read()).not.toBe(first);
	});

	test("unreadable stored text gives the parser's usual value", () => {
		const memory = memoryStorage();
		memory.items.set(KEY, "{not json");
		const settings = localStore({
			keep: () => true,
			name: NAME,
			parse: parseSettings,
			storage: () => memory.storage,
			version: 1,
		});
		expect(settings.read()).toEqual(DEFAULT_SETTINGS);
	});

	test("listeners hear writes in this tab, until they unsubscribe", () => {
		const memory = memoryStorage();
		const store = foundStore(memory);
		let calls = 0;
		const stop = store.subscribe(() => {
			calls += 1;
		});
		store.write(["a"]);
		expect(calls).toBe(1);
		stop();
		store.write(["b"]);
		expect(calls).toBe(1);
	});

	test("listeners hear another tab change this key or clear everything", () => {
		const memory = memoryStorage();
		const events = new EventTarget();
		const store = foundStore(memory, events);
		let calls = 0;
		const stop = store.subscribe(() => {
			calls += 1;
		});
		events.dispatchEvent(storageEvent(KEY));
		events.dispatchEvent(storageEvent(null));
		events.dispatchEvent(storageEvent("megacharged.other"));
		expect(calls).toBe(2);
		stop();
		events.dispatchEvent(storageEvent(KEY));
		expect(calls).toBe(2);
	});

	test("a page back from the back-forward cache reads what changed while it slept", () => {
		const memory = memoryStorage();
		const events = new EventTarget();
		const store = foundStore(memory, events);
		expect(store.read()).toEqual([]);
		let calls = 0;
		const stop = store.subscribe(() => {
			calls += 1;
		});
		// Another page marked a chest while this one was frozen: no storage event came.
		memory.items.set(KEY, '["shroom|chest-1"]');
		events.dispatchEvent(
			Object.assign(new Event("pageshow"), { persisted: false })
		);
		expect(calls).toBe(0);
		events.dispatchEvent(
			Object.assign(new Event("pageshow"), { persisted: true })
		);
		expect(calls).toBe(1);
		expect(store.read()).toEqual(["shroom|chest-1"]);
		stop();
	});

	test("with storage switched off, a change lasts for the page", () => {
		const memory = memoryStorage();
		memory.breakIt();
		const options: LocalStoreOptions<typeof DEFAULT_SETTINGS> = {
			keep: () => true,
			name: NAME,
			parse: parseSettings,
			storage: () => memory.storage,
			version: 1,
		};
		const store = localStore(options);
		expect(store.read()).toEqual(DEFAULT_SETTINGS);
		const names = { ...DEFAULT_SETTINGS, names: true };
		expect(() => store.write(names)).not.toThrow();
		expect(store.read()).toEqual(names);
	});
});
