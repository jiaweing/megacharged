/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";
import type { EntitySummary } from "@mocodb/game-data/api";
import { renderToStaticMarkup } from "react-dom/server";

import { ShelfList } from "./shelf-list";

/*
 * The shelf as the browser of a production build draws it: no environment
 * values, only the page. On 5 Dec 2026 /db/bosses went down there, because a
 * boss with an icon asked the environment for the API address.
 */

const page = globalThis as { document?: unknown };

afterEach(() => {
	page.document = undefined;
});

const BOSSES = [
	// Everything the API can send.
	{
		iconUrl: "/api/art/boss/overlord/256.webp",
		key: "overlord",
		kind: "boss",
		name: "Overlord",
		slug: "overlord",
		stats: [{ label: "Health", source: "characters.Hitpoints", value: 9000 }],
		variant: "Tier 2",
	},
	// No icon, as 59 of the 83 bosses had on that day.
	{
		key: "alarm_bell",
		kind: "boss",
		name: "Alarm Bell",
		slug: "alarm-bell",
		stats: [],
	},
	// A stat without a number, and a cover in place of an icon.
	{
		coverUrl: "/api/art/boss/axis/640.webp",
		key: "axis",
		kind: "boss",
		name: "Axis",
		slug: "axis",
		stats: [{ label: "Is ambush", source: "x", value: true }],
	},
	// No stats at all, which the type forbids and a broken record could still send.
	{ key: "bare", kind: "boss", name: "Bare", slug: "bare" },
] as unknown as EntitySummary[];

describe("a shelf with missing optional fields", () => {
	test("draws every entry with only the page to go by", () => {
		page.document = {
			documentElement: { dataset: { api: "https://api.example.test" } },
		};
		const html = renderToStaticMarkup(
			<ShelfList items={BOSSES} statLabel="Health" />
		);
		for (const boss of BOSSES) {
			expect(html).toContain(boss.name);
		}
		expect(html).toContain(
			"https://api.example.test/api/art/boss/overlord/256.webp"
		);
		expect(html).toContain(
			"https://api.example.test/api/art/boss/axis/640.webp"
		);
	});

	test("draws with no API address anywhere", () => {
		page.document = { documentElement: { dataset: {} } };
		const html = renderToStaticMarkup(<ShelfList items={BOSSES} />);
		for (const boss of BOSSES) {
			expect(html).toContain(boss.name);
		}
	});
});
