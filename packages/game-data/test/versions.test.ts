import { expect, test } from "bun:test";

import {
	parseReleaseDay,
	RELEASE_DATES,
	releaseDayOf,
} from "../src/release-dates";
import {
	compareVersions,
	oldestFirst,
	versionAfter,
	versionBefore,
} from "../src/versions";

test("versions compare by number, part by part", () => {
	expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
	expect(compareVersions("14.4.0", "14.4")).toBe(0);
	expect(oldestFirst(["14.4.0", "9.7.1", "13.5.1", "9.10.0"])).toEqual([
		"9.7.1",
		"9.10.0",
		"13.5.1",
		"14.4.0",
	]);
});

test("the version before and after one, by number", () => {
	const versions = ["14.4.0", "14.2.0", "14.3.0"];
	expect(versionBefore(versions, "14.4.0")).toBe("14.3.0");
	expect(versionBefore(versions, "14.2.0")).toBeUndefined();
	expect(versionAfter(versions, "14.2.0")).toBe("14.3.0");
	expect(versionAfter(versions, "14.4.0")).toBeUndefined();
	/* Works for a version that is not in the list yet. */
	expect(versionAfter(versions, "14.3.5")).toBe("14.4.0");
});

test("release days come from the record first, then the table", () => {
	expect(releaseDayOf("14.4.0")).toBe("2026-12-01");
	expect(releaseDayOf("14.4.0", new Date("2026-12-02T00:00:00Z"))).toBe(
		"2026-12-02"
	);
	/* Out-of-order listing dates are left out on purpose. */
	for (const version of [
		"13.4.3",
		"13.3.0",
		"9.2.4",
		"8.99.14",
		"8.95.8",
		"2.563.0",
	]) {
		expect(releaseDayOf(version)).toBeUndefined();
	}
	expect(Object.keys(RELEASE_DATES)).toHaveLength(23);
});

test("the table lists dates in version order", () => {
	const versions = oldestFirst(Object.keys(RELEASE_DATES));
	const days = versions.map((version) => RELEASE_DATES[version] ?? "");
	expect(days).toEqual([...days].sort());
});

test("a release day must be a real calendar day", () => {
	expect(parseReleaseDay("2026-12-01")?.toISOString()).toBe(
		"2026-12-01T00:00:00.000Z"
	);
	expect(parseReleaseDay("2026-02-30")).toBeUndefined();
	expect(parseReleaseDay("1 Dec 2026")).toBeUndefined();
	expect(parseReleaseDay("2026-12-1")).toBeUndefined();
});
