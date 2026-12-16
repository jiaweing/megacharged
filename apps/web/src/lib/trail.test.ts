/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { TRAIL_MAX, tidyTrail } from "./client-trail";
import { createTrail } from "./trail";

/** A trail on a clock the test moves, in seconds. */
const onClock = () => {
	const clock = { seconds: 0 };
	return { clock, trail: createTrail(() => clock.seconds * 1000) };
};

describe("trail", () => {
	test("tells pages, maps, records and searches in order, with how long ago", () => {
		const { clock, trail } = onClock();
		trail.pageOpened("/");
		trail.mapShown("cave", ["boss", "chest"]);
		clock.seconds = 10;
		trail.searchRun(4, 7);
		clock.seconds = 12.5;
		trail.recordOpened("boss/big-red");
		trail.pageOpened("/db/bosses/big-red");
		clock.seconds = 13;
		expect(trail.fields()).toEqual({
			breadcrumbs: [
				{ ago: 13, at: "/", step: "page" },
				{ ago: 13, at: "cave", step: "map" },
				{ ago: 3, chars: 4, results: 7, step: "search" },
				{ ago: 0.5, at: "boss/big-red", step: "record" },
			],
			layers: ["boss", "chest"],
			map: "cave",
			record: "boss/big-red",
		});
	});

	test("keeps the newest steps only", () => {
		const { trail } = onClock();
		for (let page = 0; page < 60; page += 1) {
			trail.pageOpened(`/patches/${page}`);
		}
		const steps = trail.fields().breadcrumbs ?? [];
		expect(steps).toHaveLength(TRAIL_MAX);
		expect(steps.at(0)).toMatchObject({ at: "/patches/40" });
		expect(steps.at(-1)).toMatchObject({ at: "/patches/59" });
	});

	test("a text being typed is one search, and one without an answer has no count", () => {
		const { trail } = onClock();
		trail.searchRun(2, 40);
		trail.searchRun(3, 11);
		trail.searchRun(6);
		expect(trail.fields().breadcrumbs).toEqual([
			{ ago: 0, chars: 6, results: undefined, step: "search" },
		]);
	});

	test("a layer switched on or off is not a step, only what shows now", () => {
		const { trail } = onClock();
		trail.mapShown("cave", ["boss", "chest"]);
		trail.mapShown("cave", ["boss"]);
		const { breadcrumbs, layers } = trail.fields();
		expect(breadcrumbs).toHaveLength(1);
		expect(layers).toEqual(["boss"]);
	});

	test("the map and record stay known on the screen's own pages and go on others", () => {
		const { trail } = onClock();
		trail.mapShown("cave", ["boss"]);
		trail.recordOpened("boss/big-red");
		trail.recordOpened(undefined);
		expect(trail.fields().record).toBeUndefined();
		trail.pageOpened("/db/bosses");
		expect(trail.fields().map).toBe("cave");
		trail.pageOpened("/credits");
		const { breadcrumbs, ...open } = trail.fields();
		expect(breadcrumbs).toHaveLength(4);
		expect(Object.values(open).filter(Boolean)).toEqual([]);
	});

	test("an address with a broken code is a page, not an error", () => {
		const { trail } = onClock();
		trail.pageOpened("/db/bosses/%E0%A4%A");
		expect(trail.fields().breadcrumbs).toEqual([
			{ ago: 0, at: "/db/bosses/%E0%A4%A", step: "page" },
		]);
	});

	test("what it sends passes the route's check unchanged", () => {
		const { trail } = onClock();
		trail.pageOpened("/patches/14.4.0");
		trail.mapShown("campaign:story", ["boss", "chaosFog"]);
		trail.pageOpened("/db/upgrade-cores/vampire-smart-ring");
		trail.searchRun(3, 2);
		const sent = JSON.parse(JSON.stringify(trail.fields()));
		expect(tidyTrail(sent)).toEqual(sent);
	});
});
