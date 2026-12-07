/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { type CaseMarker, labelCase } from "./fixtures/label-cases";
import { markPointsOf } from "./mark-points";
import { layoutMarks, type Mark } from "./marks";
import type { Category, StageMarker } from "./model";
import { MAX_ZOOM_LEVEL } from "./zoom-level";

/**
 * The "+N" of a pile counts what the filters leave on the map: the real
 * 14.4.0 pile of Cave of Spirits (Slayer, Heavy Jumper and the Chaos Fog 1
 * entry on one spot), run through the same steps as the map
 * (components/map/use-map-layout.ts).
 */

const map = labelCase("cave-of-spirits-campaign-1");
const types = new Map(map.markers.map((marker) => [marker.id, marker.type]));
const byLabel = (label: string) =>
	map.markers.find((marker) => marker.label === label) as CaseMarker;
const spots: StageMarker[] = map.markers.map((marker) => ({
	cat: marker.cat,
	f: 0,
	g: `${marker.type}:${marker.label}`,
	id: marker.id,
	label: marker.label,
	x: marker.x,
	y: marker.y,
}));

/** The mark holding Slayer's spot, as the map lays it out. */
function pileAt(
	options: {
		focus?: string;
		grouped?: boolean;
		hidden?: Category[];
		markers?: StageMarker[];
		selectedId?: string;
	} = {}
): Mark | undefined {
	const { grouped = true, selectedId } = options;
	const { keep, points } = markPointsOf(options.markers ?? spots, {
		focus: options.focus,
		hidden: options.hidden,
		selectedId,
		typeOf: (marker) => types.get(marker.id) ?? "landmark",
	});
	const slayer = byLabel("Slayer");
	const fog = byLabel("Chaos Fog 1");
	const jumper = byLabel("Heavy Jumper");
	return layoutMarks(points, {
		grouped,
		keep,
		level: MAX_ZOOM_LEVEL,
		selectedId,
	}).find((mark) =>
		[slayer.id, fog.id, jumper.id].some((id) => mark.ids.includes(id))
	);
}

/** What the "+N" badge says: the markers under the lead. */
const more = (mark?: Mark) => (mark ? mark.ids.length - 1 : -1);

describe("pile caps follow the filters", () => {
	test("all shown: one pin and +2", () => {
		const pile = pileAt();
		expect(pile?.kind).toBe("pile");
		expect(more(pile)).toBe(2);
	});

	test("Chaos Fog off: the two campaign bosses, +1", () => {
		const pile = pileAt({ hidden: ["chaosFog"] });
		expect(pile?.kind).toBe("pile");
		expect(more(pile)).toBe(1);
		expect(pile?.ids).not.toContain(byLabel("Chaos Fog 1").id);
	});

	test("campaign bosses off: the Chaos Fog entry stands alone, no cap", () => {
		const pile = pileAt({ hidden: ["campaignBoss"] });
		expect(pile?.kind).toBe("pin");
		expect(pile?.lead).toBe(byLabel("Chaos Fog 1").id);
		expect(more(pile)).toBe(0);
	});

	test("a picked marker of a switched off category stays, and leads its pile", () => {
		const fog = byLabel("Chaos Fog 1");
		const pile = pileAt({ hidden: ["chaosFog"], selectedId: fog.id });
		expect(pile?.kind).toBe("pile");
		expect(pile?.lead).toBe(fog.id);
		expect(more(pile)).toBe(2);
	});

	test("markers hidden as found leave the count", () => {
		const jumper = byLabel("Heavy Jumper");
		const pile = pileAt({
			markers: spots.filter((marker) => marker.id !== jumper.id),
		});
		expect(more(pile)).toBe(1);
		expect(pile?.ids).not.toContain(jumper.id);
	});

	test("Group nearby off keeps the pile and its count", () => {
		expect(more(pileAt({ grouped: false }))).toBe(2);
		expect(more(pileAt({ grouped: false, hidden: ["chaosFog"] }))).toBe(1);
	});

	test("the picked out group's markers are kept apart from stacks but stay in a pile", () => {
		const slayer = byLabel("Slayer");
		const pile = pileAt({ focus: `campaignBoss:${slayer.label}` });
		expect(pile?.kind).toBe("pile");
		expect(pile?.lead).toBe(slayer.id);
		expect(more(pile)).toBe(2);
	});
});
