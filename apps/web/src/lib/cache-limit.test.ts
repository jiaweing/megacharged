import { expect, test } from "bun:test";

import { cacheLimit } from "./cache-limit";

const AREA = "/entities/area/corrupted-cave";

test("an answer too big to keep is not offered to the cache again", () => {
	const limit = cacheLimit();
	expect(limit.isTooBig(AREA)).toBe(false);
	// Live sizes of 14.4.0: Corrupted Shrine was dropped, Corrupted Ruins was kept.
	limit.note(AREA, 1_621_099);
	expect(limit.isTooBig(AREA)).toBe(true);
	limit.note(AREA, 1_501_891);
	expect(limit.isTooBig(AREA)).toBe(false);
});

test("it remembers a fixed number of paths, the latest ones", () => {
	const limit = cacheLimit({ maxBytes: 10, maxPaths: 2 });
	for (const path of ["a", "b", "a", "c"]) {
		limit.note(path, 11);
	}
	expect(["a", "b", "c"].map(limit.isTooBig)).toEqual([true, false, true]);
});
