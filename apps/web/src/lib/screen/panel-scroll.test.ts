import { describe, expect, test } from "bun:test";

import { panelName, startsAtTop } from "./panel-scroll";

describe("where a panel starts", () => {
	test("every panel has a name of its own", () => {
		expect(panelName({ route: { view: "map" }, tab: "legend" })).toBe("legend");
		expect(panelName({ route: { view: "map" }, tab: "jobs" })).toBe("jobs");
		expect(panelName({ route: { view: "browse" }, tab: "browse" })).toBe("/db");
		expect(panelName({ route: { view: "versions" }, tab: "browse" })).toBe(
			"/patches"
		);
		expect(
			panelName({
				browseKind: "passive",
				route: { kind: "passive", view: "kind" },
				tab: "browse",
			})
		).toBe("/db/passives");
	});

	test("a record open beside its list does not rename the list", () => {
		expect(
			panelName({
				browseKind: "ride",
				route: { kind: "ride", slug: "some-ride", view: "record" },
				tab: "browse",
			})
		).toBe("/db/rides");
	});

	test("a list just opened starts at its top", () => {
		expect(startsAtTop("/db", "/db/passives")).toBe(true);
		expect(startsAtTop("legend", "/db/passives")).toBe(true);
		expect(startsAtTop("/db/rides", "/db/passives")).toBe(true);
		expect(startsAtTop("/db", "/patches")).toBe(true);
		expect(startsAtTop("/patches", "/patches/14.4.0")).toBe(true);
	});

	test("what the reader goes back to stays where it was left", () => {
		expect(startsAtTop("/db/passives", "/db")).toBe(false);
		expect(startsAtTop("/patches", "/db")).toBe(false);
		expect(startsAtTop("/patches/14.4.0", "/patches")).toBe(false);
		expect(startsAtTop("/db/passives", "/db/passives")).toBe(false);
		expect(startsAtTop("/db", "legend")).toBe(false);
	});
});
