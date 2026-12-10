/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import {
	CHAOS_OUTLINE_IDS,
	CHAOS_OUTLINE_PAINT,
	CHAOS_OUTLINE_STOPS,
	ChaosOutlineDefs,
} from "./chaos-outline";

const CSS = readFileSync(
	join(import.meta.dir, "../../../../../packages/ui/src/styles/chaos.css"),
	"utf8"
);

/** The selectors of chaos.css, read the way a browser matches them. */
const iconRules = [...CSS.matchAll(/img[^{,]*\[src\*="([^"]+)"\]/g)].map(
	(m) => m[1] as string
);

/** Icon URLs as the API hands them out (/api/entities/boss, 14.4.0). */
const CHAOS_ICONS = [
	"/api/art/icon/boss/chaos-papa/256.webp?v=56398f8f5a780c3f6350",
	"/api/art/icon/boss/chaos-smasher/96.webp?v=b623fa2be6bc6f889f7a",
	"/api/art/icon/boss/chaos-corrupt-spirit/256.webp?v=7567a93f39764f25ad0e",
];
const PLAIN_ICONS = [
	"/api/art/icon/boss/heavy-scorcher/256.webp?v=1",
	"/api/art/icon/boss/smasher/96.webp?v=1",
	"/api/art/icon/monster/angry-root/96.webp?v=1",
	"/api/art/cover/area/chaos-arena/640.webp?v=1",
];

const matches = (url: string): boolean =>
	iconRules.some((part) => url.includes(part));

describe("Chaos outline", () => {
	test("draws both filters with the gradient ring under the icon", () => {
		const html = renderToStaticMarkup(<ChaosOutlineDefs />);
		for (const id of Object.values(CHAOS_OUTLINE_IDS)) {
			expect(html).toContain(`id="${id}"`);
		}
		expect(html).toContain('operator="dilate"');
		expect(html).toContain('operator="in"');
		expect(html).toContain('aria-hidden="true"');
	});

	test("the gradient runs through the site's Chaos purples", () => {
		const svg = decodeURIComponent(
			CHAOS_OUTLINE_PAINT.replace("data:image/svg+xml,", "")
		);
		for (const color of CHAOS_OUTLINE_STOPS) {
			expect(svg).toContain(`stop-color='${color}'`);
		}
		expect(CHAOS_OUTLINE_STOPS).toContain("#b840fa");
	});

	test("chaos.css names the filters the page draws", () => {
		expect(CSS).toContain(`url("#${CHAOS_OUTLINE_IDS.small}")`);
		expect(CSS).toContain(`url("#${CHAOS_OUTLINE_IDS.large}")`);
	});

	test("every Chaos icon gets the outline, and nothing else does", () => {
		expect(iconRules.length).toBeGreaterThan(0);
		for (const url of CHAOS_ICONS) {
			expect(matches(url)).toBe(true);
		}
		for (const url of PLAIN_ICONS) {
			expect(matches(url)).toBe(false);
		}
	});
});
