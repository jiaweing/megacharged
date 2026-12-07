/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { labelCase } from "./fixtures/label-cases";
import {
	type LabelInput,
	placeMapLabels,
	placeMapLabelsSteps,
} from "./label-items";
import { estimateWidth, ZONE_NAME } from "./label-measure";
import { rankOf } from "./marker-types";
import { layoutMarks } from "./marks";
import { runSlice, runToEnd } from "./slice";

/** The names of Corrupted Castle (136 bosses, 472 monsters) at a close level, names on. */
function castleInput(level: number): LabelInput {
	const map = labelCase("corrupted-castle");
	const byId = new Map(map.markers.map((marker) => [marker.id, marker]));
	return {
		labelOf: (id) => byId.get(id)?.label ?? "",
		level,
		marks: layoutMarks(map.markers, { grouped: false, level }),
		measure: estimateWidth,
		names: true,
		zones: map.zones.map((zone) => ({
			circle: zone.circle,
			id: zone.id,
			rank: rankOf("fogArea"),
			rings: zone.rings,
			room: zone.room,
			width: estimateWidth(zone.label, ZONE_NAME),
			x: zone.x,
			y: zone.y,
		})),
	};
}

describe("a placement run in slices", () => {
	test("pauses many times on a big map and places the same names as one go", () => {
		const input = castleInput(20);
		const steps = placeMapLabelsSteps(input);
		let slices = 0;
		let out = runSlice(steps, 0, () => 0);
		while (!out.done) {
			slices += 1;
			out = runSlice(steps, 0, () => 0);
		}
		expect(slices).toBeGreaterThan(10);
		const once = placeMapLabels(input);
		expect(out.value.pins.size).toBeGreaterThan(50);
		expect([...out.value.pins]).toEqual([...once.pins]);
		expect([...out.value.zones]).toEqual([...once.zones]);
	});

	test("a slice stops when its time is up and goes on from there", () => {
		let clock = 0;
		const steps = placeMapLabelsSteps(castleInput(20));
		// Each step takes 1 ms on this clock; a 3 ms slice stops after 3 steps.
		const first = runSlice(steps, 3, () => {
			clock += 1;
			return clock;
		});
		expect(first.done).toBe(false);
		expect(clock).toBe(4);
		expect(runToEnd(steps).pins.size).toBeGreaterThan(50);
	});
});
