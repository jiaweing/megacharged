import type { EntityKind } from "../kinds";
import { amount, asText, healthShare, msAsSeconds, yesNo } from "./format";
import { dropped, kept, type StatRule } from "./rule";
import { notSentinel } from "./shows";

const CREATURES: readonly EntityKind[] = [
	"monster",
	"boss",
	"event",
	"friendly",
];

/**
 * characters.csv columns and the weapon skill of a monster, boss or map event
 * (tools/extract/src/import/creatures.ts).
 */
export const CREATURE_RULES: StatRule[] = [
	// Damage leads: it differs from creature to creature, where base health is
	// 97,200 for 56 of 83 released bosses and would lead every card the same.
	kept("skills.Damage", CREATURES, {
		format: amount,
		hint: "Damage of one hit of its main attack.",
		label: "Damage per hit",
		reason:
			"Damage of the creature's weapon skill, on the same scale as hunter health; 144 to 30,000. The skills table writes 999 and 9999 (a mass stun, a metal detector, an event weapon) for a hit that ends anything; those are not shown. Real values reach 50,000 and are never all nines.",
		shows: notSentinel,
		sortLabel: "Most damage",
		unit: "damage",
	}),
	kept("characters.Health", CREATURES, {
		format: amount,
		hint: "Before the health bonus each fight adds.",
		label: "Base health",
		reason:
			"Hit points; 140 to 600,000 across released monsters, bosses and events (one scripted Drog variant has 1, as in the game data). It is the characters table's base value: each battle scene adds its own boss health percent (-20% to +130%), so it is labelled base health and gets no sort (56 of 83 bosses share 97,200). The characters table writes 99999, 999999, 9999999 and 99999999 (52 rows: dummies, escorts, friendly fighters) for health no hunter can empty; those are not shown. Real values reach 10,000,000 and are never all nines.",
		shows: notSentinel,
		unit: "hit points",
	}),
	kept("skills.CooldownMs", CREATURES, {
		format: msAsSeconds,
		label: "Attack cooldown",
		reason:
			"Wait between uses of its weapon skill, in milliseconds (0.5 to 12 s on released creatures); the game shows cooldowns in seconds (TID_INFO_STAT.Cooldown). The skills table writes 99999 and 999999 (13 rows) for a skill that never comes back; those are not shown. Real values reach 360,000 and are never all nines.",
		shows: notSentinel,
		unit: "seconds",
	}),
	kept("characters.Stage2HealthPercent", CREATURES, {
		format: healthShare,
		hint: "The fight changes when its health drops to this.",
		label: "Phase 2 at",
		reason:
			"Health share where a boss turns to its second phase (33 to 90); the game's boss texts describe these phases.",
		unit: "percent of health",
	}),
	kept("characters.Stage3HealthPercent", CREATURES, {
		format: healthShare,
		hint: "The fight changes again when its health drops to this.",
		label: "Phase 3 at",
		reason: "Health share where a boss turns to its third phase (15 to 50).",
		unit: "percent of health",
	}),
	kept("characters.ImmuneToStun", ["monster", "event"], {
		format: yesNo,
		hint: "Stun gadgets and attacks do not stop it.",
		label: "Immune to stuns",
		reason:
			'Set on 9 monsters; the game\'s gadget texts stun "non-boss monsters", so this tells which monsters ignore them.',
		unit: "yes or no",
	}),
	dropped(
		"characters.ImmuneToStun",
		["friendly"],
		"Hunters do not fight friendlies, so whether a stun stops one says nothing to a player."
	),
	dropped(
		"characters.ImmuneToStun",
		["boss"],
		'The game says "Bosses are immune to stuns" (TID_DEATH_HINT_5) for every boss, but the column is set on only 11 of 83, so showing it would suggest the others can be stunned.'
	),
	dropped(
		"characters.MovementSpeed",
		CREATURES,
		"Game units per second (120 to 600) with no unit or reference the game shows to players."
	),
	dropped(
		"characters.AggroRadius",
		CREATURES,
		"Detection radius in game units (150 to 12000); a tuning value."
	),
	dropped(
		"characters.DynamicHealth",
		CREATURES,
		"Not set on any released creature; meaning cannot be confirmed."
	),
	dropped(
		"skills.AttackRange",
		CREATURES,
		"Reach in game units (30 to 12000) with no unit the game shows for monsters."
	),
];

/**
 * resources.csv columns of a material, a monster or friendly drop that
 * daily jobs ask for (tools/extract/src/import/materials.ts).
 */
/** resources.MaxStorageCount of a material a hunter can hold without limit. */
const NO_LIMIT = 100_000;

export const MATERIAL_RULES: StatRule[] = [
	kept("resources.Rarity", ["material"], {
		format: asText,
		label: "Rarity",
		reason:
			"Common, Rare or Epic as the resources table writes it; the game colours a material's icon by it.",
		unit: "rarity",
	}),
	kept("resources.MaxStorageCount", ["material"], {
		format: amount,
		hint: "Most of it a hunter can hold at once.",
		label: "Max storage",
		reason:
			"How many of the material a hunter can keep (1 to 100 on released materials). The table writes 100000 on 4 rows for no limit; those are not shown.",
		shows: (value) => typeof value === "number" && value < NO_LIMIT,
		sortLabel: "Most storage",
		unit: "items",
	}),
];
