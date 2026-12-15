/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	SESSION_HEADER,
	SESSION_KEY,
	sessionId,
	shortId,
	withSession,
} from "./session-id";

const SAFE_ID = /^[A-Za-z0-9_-]{12}$/;

/** A stand-in for the tab's sessionStorage. */
const memoryStorage = (start: Record<string, string> = {}) => {
	const kept = new Map(Object.entries(start));
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		kept,
		setItem: (key: string, value: string) => {
			kept.set(key, value);
		},
	};
};

describe("sessionId", () => {
	test("a short id is 12 safe characters, and new each time", () => {
		const ids = new Set(Array.from({ length: 50 }, shortId));
		expect(ids.size).toBe(50);
		for (const id of ids) {
			expect(id).toMatch(SAFE_ID);
		}
	});

	test("keeps a new id in the tab and gives it back after", () => {
		const storage = memoryStorage();
		const first = sessionId(storage);
		expect(first).toMatch(SAFE_ID);
		expect(storage.kept.get(SESSION_KEY)).toBe(first);
		expect(sessionId(storage)).toBe(first);
	});

	test("gives back the id the tab already holds", () => {
		const storage = memoryStorage({ [SESSION_KEY]: "Tab_session1" });
		expect(sessionId(storage)).toBe("Tab_session1");
	});

	test("replaces an odd id the tab holds", () => {
		const storage = memoryStorage({ [SESSION_KEY]: "<not an id>" });
		const id = sessionId(storage);
		expect(id).toMatch(SAFE_ID);
		expect(storage.kept.get(SESSION_KEY)).toBe(id);
	});

	test("still gives an id when storage is blocked", () => {
		const blocked = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		const id = sessionId(blocked);
		expect(id).toMatch(SAFE_ID);
		expect(sessionId(blocked)).toBe(id);
	});

	test("outside a browser there is no id and reads go out as they were", () => {
		expect(sessionId()).toBeUndefined();
		const init = { cache: "reload" } as const;
		expect(withSession(init)).toBe(init);
		expect(SESSION_HEADER).toBe("x-session-id");
	});
});
