/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Mark } from "@/lib/map/marks";
import type { StageGroup } from "@/lib/map/model";

import { CountMark } from "./stage-marks";

/*
 * Map marks are the game's own icons with no ring round them (#6): a count
 * bubble shows the icon of the marker it grew from and its count, and a "+N"
 * badge is a plain tag.
 */

const markOf = (kind: Mark["kind"], ids: string[]): Mark =>
	({
		cats: { monster: ids.length },
		id: `${kind}:${ids[0]}`,
		ids,
		kind,
		lead: ids[0],
		leadCat: "monster",
		leadType: "monster",
		picked: false,
		rank: 0,
		x: 10,
		y: 20,
	}) as Mark;

const SLIME = {
	cat: "monster",
	count: 3,
	iconUrl: "/api/art/monster/slime/96.webp",
	id: "slime",
	name: "Slime",
} as StageGroup;

const noop = () => undefined;

describe("CountMark", () => {
	test("a bubble is its lead's icon with its count, and no ring", () => {
		const html = renderToStaticMarkup(
			<CountMark
				group={SLIME}
				mark={markOf("bubble", ["a", "b", "c"])}
				onOpen={noop}
			/>
		);
		expect(html).toContain('src="/api/art/monster/slime/96.webp"');
		expect(html).toContain('<span class="moco-cluster-count">3</span>');
		expect(html).not.toContain("--ring");
		expect(html).not.toContain("conic-gradient");
	});

	test("a bubble without a group icon shows its category's sign", () => {
		const html = renderToStaticMarkup(
			<CountMark mark={markOf("bubble", ["a", "b"])} onOpen={noop} />
		);
		expect(html).toContain("<svg");
		expect(html).toContain('<span class="moco-cluster-count">2</span>');
		expect(html).not.toContain("<img");
	});

	test('a "+N" badge is a plain tag, with no ring', () => {
		const html = renderToStaticMarkup(
			<CountMark mark={markOf("stack", ["a", "b", "c"])} onOpen={noop} />
		);
		expect(html).toContain(">+2</button>");
		expect(html).not.toContain("--ring");
		expect(html).not.toContain("<img");
	});
});
