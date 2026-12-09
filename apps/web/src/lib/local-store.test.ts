import { describe, expect, test } from "bun:test";
import {
	type KeyValueStorage,
	type LocalStoreOptions,
	localStore,
} from "./local-store";
import { DEFAULT_SETTINGS, parseFound, parseSettings } from "./map/found";

const KEY = "megacharged.test";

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
		keep: (marks: string[]) => marks.length > 0,
		key: KEY,
		parse: parseFound,
		storage: () => memory.storage,
	});

describe("localStore", () => {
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
			key: KEY,
			parse: parseSettings,
			storage: () => memory.storage,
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

	test("with storage switched off, a change lasts for the page", () => {
		const memory = memoryStorage();
		memory.breakIt();
		const options: LocalStoreOptions<typeof DEFAULT_SETTINGS> = {
			keep: () => true,
			key: KEY,
			parse: parseSettings,
			storage: () => memory.storage,
		};
		const store = localStore(options);
		expect(store.read()).toEqual(DEFAULT_SETTINGS);
		const names = { ...DEFAULT_SETTINGS, names: true };
		expect(() => store.write(names)).not.toThrow();
		expect(store.read()).toEqual(names);
	});
});
