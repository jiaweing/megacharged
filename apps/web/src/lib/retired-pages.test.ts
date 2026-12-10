import { describe, expect, test } from "bun:test";

import { RETIRED_PAGES, retiredPageRedirects } from "./retired-pages";

describe("retiredPageRedirects", () => {
	test("sends every retired page to the map for good", () => {
		expect(retiredPageRedirects()).toEqual([
			{ destination: "/", permanent: true, source: "/leaderboards" },
		]);
	});

	test("covers each retired page once", () => {
		const sources = retiredPageRedirects().map((rule) => rule.source);
		expect(sources).toEqual([...RETIRED_PAGES]);
	});
});
