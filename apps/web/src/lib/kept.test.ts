/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { kept } from "./kept";

/** A read that counts itself, under a clock the test moves. */
function setup(answer: (n: number) => string | null | undefined, max = 10) {
	let clock = 0;
	let reads = 0;
	const get = kept(
		() => {
			reads += 1;
			return Promise.resolve(answer(reads));
		},
		{
			isGood: (value) => typeof value === "string",
			max,
			now: () => clock,
			staleMs: 1000,
			ttlMs: 100,
		}
	);
	return {
		get,
		pass: (ms: number) => {
			clock += ms;
		},
		reads: () => reads,
	};
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("kept", () => {
	test("reads once for everyone who asks while it is fresh", async () => {
		const { get, reads } = setup((n) => `v${n}`);
		expect(await Promise.all([get("a"), get("a")])).toEqual(["v1", "v1"]);
		expect(await get("a")).toBe("v1");
		expect(reads()).toBe(1);
	});

	test("hands out the old answer while it makes a new one", async () => {
		const { get, pass } = setup((n) => `v${n}`);
		await get("a");
		pass(100);
		expect(await get("a")).toBe("v1");
		await settle();
		expect(await get("a")).toBe("v2");
	});

	test("waits for a new answer when the old one is too old", async () => {
		const { get, pass } = setup((n) => `v${n}`);
		await get("a");
		pass(1000);
		expect(await get("a")).toBe("v2");
	});

	test("lets go of a record that is gone, and never keeps its absence", async () => {
		const { get, pass, reads } = setup((n) => (n === 1 ? "v1" : null));
		await get("a");
		pass(100);
		expect(await get("a")).toBe("v1");
		await settle();
		expect(await get("a")).toBeNull();
		expect(await get("a")).toBeNull();
		expect(reads()).toBe(4);
	});

	test("keeps the old answer through a read that failed", async () => {
		const { get, pass } = setup((n) => (n === 2 ? undefined : `v${n}`));
		await get("a");
		pass(100);
		await get("a");
		await settle();
		expect(await get("a")).toBe("v1");
		await settle();
		expect(await get("a")).toBe("v3");
	});

	test("keeps no more than its limit, the last asked for", async () => {
		const { get, reads } = setup((n) => `v${n}`, 2);
		await get("a");
		await get("b");
		await get("a");
		await get("c");
		await get("a");
		expect(reads()).toBe(3);
		await get("b");
		expect(reads()).toBe(4);
	});
});
