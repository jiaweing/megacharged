import { describe, expect, test } from "bun:test";
import { sameStats, variantTags } from "./variants";

const stat = (label: string, value: number) => ({ label, source: "t", value });

describe("variantTags", () => {
	test("names the part each variant adds", () => {
		const tags = variantTags([
			{ character: "BeetleVault", stats: [] },
			{ character: "BeetleVaultElite", stats: [] },
			{ character: "BeetleVaultHard", stats: [] },
		]);
		expect(tags.get("BeetleVault")).toBe("Standard");
		expect(tags.get("BeetleVaultElite")).toBe("Elite");
		expect(tags.get("BeetleVaultHard")).toBe("Hard");
	});
	test("spaces out names that share nothing", () => {
		const tags = variantTags([
			{ character: "IronBell", stats: [] },
			{ character: "MegaBell2", stats: [] },
		]);
		expect(tags.get("IronBell")).toBe("Iron Bell");
		expect(tags.get("MegaBell2")).toBe("Mega Bell 2");
	});
	test("reads snake case game ids as words", () => {
		const tags = variantTags([
			{ character: "RunningNpcEvent", stats: [] },
			{ character: "W00_ANOMALY_RESEARCH_Researcher", stats: [] },
		]);
		expect(tags.get("RunningNpcEvent")).toBe("Running Npc Event");
		expect(tags.get("W00_ANOMALY_RESEARCH_Researcher")).toBe(
			"Anomaly Research Researcher"
		);
	});
	test("cuts back to a word start", () => {
		const tags = variantTags([
			{ character: "Bell", stats: [] },
			{ character: "Bells", stats: [] },
		]);
		expect(tags.get("Bells")).toBe("Bells");
	});
});

describe("sameStats", () => {
	test("true when every value matches", () => {
		expect(
			sameStats([
				{ character: "A", stats: [stat("Health", 1), stat("Speed", 2)] },
				{ character: "B", stats: [stat("Speed", 2), stat("Health", 1)] },
			])
		).toBe(true);
	});
	test("false when one differs", () => {
		expect(
			sameStats([
				{ character: "A", stats: [stat("Health", 1)] },
				{ character: "B", stats: [stat("Health", 2)] },
			])
		).toBe(false);
	});
});
