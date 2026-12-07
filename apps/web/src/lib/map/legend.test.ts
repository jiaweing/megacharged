/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { MapMarker, ResolvedRef } from "@mocodb/game-data/entity";
import type { MapZone } from "@mocodb/game-data/zone";

import fixture from "./fixtures/marker-types-14.4.0.json";
import { legendRows } from "./legend";
import {
	categorySigns,
	categoryType,
	iconSource,
	MARKER_TYPE_LIST,
	type MarkerType,
	signOf,
} from "./marker-types";
import { type Glyph, isZoneCategory, type StageGroup } from "./model";
import { buildStage } from "./stage-build";

/*
 * Real markers and zones of the 14.4.0 import (fixtures/marker-types-14.4.0.json:
 * one marker per distinct thing over nine maps that together hold every marker
 * type of the release), run through the same code as the map: buildStage for
 * the pins and groups, legendRows for the legend.
 */

const SIGNS = new Map<string, Glyph>(
	fixture.signs.map((name) => [
		name,
		{ name, tint: false, url: `/api/art/ui/glyph-${name}/64.webp` },
	])
);
const links = fixture.links as Record<string, ResolvedRef>;
const built = buildStage(
	{
		markers: fixture.markers as unknown as MapMarker[],
		zones: fixture.zones as unknown as MapZone[],
	},
	links,
	SIGNS,
	(ref) => ref?.iconUrl
);
const stage = { glyphs: categorySigns(SIGNS), groups: built.groups };
const rows = legendRows(stage);

/** What a pin or a legend row draws: the thing's own icon, else its sign. */
const picture = (group: StageGroup) => ({
	from: iconSource(group),
	url: group.iconUrl ?? group.glyph?.url,
});

describe("legend from the type table", () => {
	test("every marker on the map is in the legend with the picture its pin shows", () => {
		const byId = new Map(built.groups.map((group) => [group.id, group]));
		for (const marker of built.markers) {
			const pin = byId.get(marker.g);
			expect(pin).toBeDefined();
			const row = rows.find((r) => r.cat === marker.cat);
			const inLegend = row?.groups.find((group) => group.id === marker.g);
			expect(inLegend).toBeDefined();
			if (pin && inLegend) {
				expect(picture(inLegend)).toEqual(picture(pin));
				expect(inLegend.type).toBe(pin.type);
			}
		}
	});

	test("nothing is in the legend that the map does not have", () => {
		for (const row of rows) {
			const onMap = built.markers.filter((marker) => marker.cat === row.cat);
			expect(onMap.length).toBe(row.count);
			for (const group of row.groups) {
				const markers = built.markers.filter((marker) => marker.g === group.id);
				expect(markers.length).toBe(group.count);
				expect(group.cat).toBe(row.cat);
			}
		}
		const cats = new Set(built.markers.map((marker) => marker.cat));
		expect(rows.map((row) => row.cat).sort()).toEqual([...cats].sort());
	});

	test("every type of the release is on these maps, each with a game picture", () => {
		const types = new Set(built.groups.map((group) => group.type));
		// No prop of 14.4.0 is a "generic npc"; every other type is in the data.
		expect(MARKER_TYPE_LIST.filter((type) => !types.has(type))).toEqual([
			"npc",
		]);
		for (const group of built.groups) {
			expect(picture(group).from).not.toBe("offline");
			expect(group.glyph).toEqual(signOf(group.type, SIGNS));
		}
	});

	test("a category row shows its lead type's sign, the same as that type's pins", () => {
		for (const row of rows) {
			expect(row.type).toBe(categoryType(row.cat));
			expect(row.glyph).toEqual(signOf(row.type, SIGNS));
		}
	});

	test("fast travel, stations and gates each show their own game sign", () => {
		const signOfGroup = (type: MarkerType) =>
			built.groups.find((group) => group.type === type)?.glyph?.name;
		expect(signOfGroup("fastTravel")).toBe("teleport-camapign");
		expect(signOfGroup("fastTravelLocked")).toBe("teleport-locked");
		expect(signOfGroup("mocoStation")).toBe("bonfire-campaign");
		expect(signOfGroup("teleportGate")).toBe("teleport");
		expect(signOfGroup("teleportGateLocked")).toBe("teleport-locked");
		expect(signOfGroup("safeArea")).toBe("bonfire");
		const viewpoint = built.groups.find((group) => group.type === "viewpoint");
		expect(viewpoint && iconSource(viewpoint)).toBe("needs-drawn");
		expect(viewpoint?.cat).toBe("landmark");
	});

	test("records with their own game icon show it; the rest show their type's sign", () => {
		const records = built.groups.filter((group) => group.entry);
		expect(records.some((group) => group.iconUrl)).toBe(true);
		expect(records.some((group) => !group.iconUrl)).toBe(true);
		for (const group of records) {
			const own = group.entry
				? Object.values(links).find((link) => link.slug === group.entry?.slug)
						?.iconUrl
				: undefined;
			// Zones never take a record's icon: they are drawn as their shape.
			expect(group.iconUrl).toBe(isZoneCategory(group.cat) ? undefined : own);
		}
	});
});
