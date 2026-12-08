import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";

import manifest from "@/app/manifest";

import { BAR_COLOR } from "./bar-color";

const TOKENS = new URL(
	"../../../../packages/ui/src/styles/tokens.css",
	import.meta.url
);

describe("BAR_COLOR", () => {
	it("is the token the top bar is drawn in", () => {
		const night = [
			...readFileSync(TOKENS, "utf8").matchAll(/--moco-night:\s*([^;]+);/g),
		].map((match) => match[1]?.trim().toLowerCase());
		expect(night.length).toBeGreaterThan(0);
		expect(new Set(night)).toEqual(new Set([BAR_COLOR]));
	});

	it("is the colour of the installed app's bar", () => {
		expect(manifest().theme_color).toBe(BAR_COLOR);
	});
});
