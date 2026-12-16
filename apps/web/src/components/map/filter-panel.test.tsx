/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Stage, StageGroup } from "@/lib/map/model";

import { FilterPanel } from "./filter-panel";

/*
 * A campaign map's legend has its own switch to show every spawn at once, one
 * pin each (#4): the map settings' "Group nearby" turned the other way. Made-up
 * stages only, no game data.
 */

const DROG = {
	cat: "monster",
	count: 3,
	id: "drog",
	name: "Drog",
	type: "monster",
} as StageGroup;

const stageOf = (campaign?: string) =>
	({
		campaign,
		entry: { kind: "area", slug: "made-up" },
		facts: [],
		glyphs: {},
		ground: {},
		groups: [DROG],
		height: 10,
		legend: {},
		markers: [],
		name: "Made-up Area",
		param: "made-up",
		unplaced: [],
		width: 10,
		zones: [],
	}) as unknown as Stage;

const noop = () => undefined;

const SWITCH_OFF = /aria-label="Every spawn at once[^"]*" aria-pressed="false"/;
const SWITCH_ON = /aria-label="Every spawn at once[^"]*" aria-pressed="true"/;

const legendOf = (stage: Stage, everySpawn?: { on: boolean }) =>
	renderToStaticMarkup(
		<FilterPanel
			everySpawn={everySpawn ? { ...everySpawn, onToggle: noop } : undefined}
			hidden={[]}
			onFocus={noop}
			onSetAll={noop}
			onToggle={noop}
			onToggleItem={noop}
			stage={stage}
			stateOf={() => "on"}
		/>
	);

describe("every spawn at once", () => {
	test("a campaign map's legend has the switch, pressed when every spawn shows", () => {
		const off = legendOf(stageOf("Dragonling World"), { on: false });
		expect(off).toContain(
			'aria-label="Every spawn at once. Close pins share a count"'
		);
		expect(off).toMatch(SWITCH_OFF);

		const on = legendOf(stageOf("Dragonling World"), { on: true });
		expect(on).toContain(
			'aria-label="Every spawn at once. One pin each, on every map"'
		);
		expect(on).toMatch(SWITCH_ON);
	});

	test("a map without the switch shows none", () => {
		expect(legendOf(stageOf())).not.toContain("Every spawn at once");
	});
});
