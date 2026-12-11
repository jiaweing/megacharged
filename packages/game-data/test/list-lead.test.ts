import { expect, test } from "bun:test";

import type { Stat } from "../src/entity";
import { cardStat, listLead } from "../src/stats/registry";

const gadget = (stats: Record<string, number>): { stats: Stat[] } => ({
	stats: Object.entries(stats).map(([source, value]) => ({
		label: source,
		source,
		value,
	})),
});

test("every card of a list leads with the stat nearly all of them have", () => {
	const gadgets = [
		gadget({ "skills.CooldownMs": 20_000, "skills.Damage": 2319 }),
		gadget({ "skills.CooldownMs": 12_000 }),
		gadget({ "skills.CooldownMs": 8000 }),
		gadget({ "skills.CooldownMs": 30_000 }),
		gadget({ "skills.CooldownMs": 45_000 }),
	];
	expect(listLead("gadget", gadgets)).toBe("skills.CooldownMs");
});

test("records with little in common keep their own first stat", () => {
	const mixed = [
		gadget({ "skills.Damage": 100 }),
		gadget({ "skills.CooldownMs": 12_000 }),
	];
	expect(listLead("gadget", mixed)).toBeUndefined();
	expect(listLead("gadget", [])).toBeUndefined();
});

test("a card shows the list's stat only when the record has it", () => {
	const { stats } = gadget({ "skills.CooldownMs": 20_000 });
	expect(cardStat("gadget", stats, "skills.CooldownMs")?.shown.label).toBe(
		"Cooldown"
	);
	expect(cardStat("gadget", stats, "skills.Damage")).toBeUndefined();
});
