import { expect, test } from "bun:test";

import { memoize } from "../src/memo";

/* The in-process memo behind /api/status. */

test("loads once per period, shares a running load and forgets failures", async () => {
	let clock = 0;
	let loads = 0;
	const outcomes: ("ok" | "down")[] = ["ok", "down", "ok"];
	const value = memoize(
		() => {
			loads += 1;
			return outcomes[loads - 1] === "down"
				? Promise.reject(new Error("down"))
				: Promise.resolve(loads);
		},
		1000,
		() => clock
	);
	expect(await Promise.all([value(), value()])).toEqual([1, 1]);
	clock = 999;
	expect(await value()).toBe(1);
	clock = 1000;
	await expect(value()).rejects.toThrow("down");
	expect(await value()).toBe(3);
	expect(loads).toBe(3);
});
