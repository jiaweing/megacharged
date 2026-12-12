import { describe, expect, test } from "bun:test";

import { skinLabel, skinNameParts } from "./skin-name";

describe("skinNameParts", () => {
	test("splits the line from the finish at the game's dash", () => {
		expect(skinNameParts("Armored Slugger – Cerulean")).toEqual({
			finish: "Cerulean",
			golden: false,
			line: "Armored Slugger",
		});
	});

	test("takes the golden mark off the end", () => {
		const parts = skinNameParts("Akuma’s Zapsicle – Firewall (Golden)");
		expect(parts).toEqual({
			finish: "Firewall",
			golden: true,
			line: "Akuma’s Zapsicle",
		});
		expect(skinLabel(parts)).toBe("Firewall, Golden");
	});

	test("keeps a name without a finish whole, and a hyphen inside a word", () => {
		expect(skinNameParts("Extra Squiddy Squid Blades")).toEqual({
			golden: false,
			line: "Extra Squiddy Squid Blades",
		});
		const golden = skinNameParts("Buzz-Kill (Golden)");
		expect(golden).toEqual({ golden: true, line: "Buzz-Kill" });
		expect(skinLabel(golden)).toBe("Golden");
		expect(skinLabel(skinNameParts("Buzz-Kill"))).toBeUndefined();
	});
});
