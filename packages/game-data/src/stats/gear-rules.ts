import type { EntityKind } from "../kinds";
import {
	amount,
	countOf,
	degrees,
	hunterLevel,
	msAsSeconds,
	permilleBoost,
	permilleShare,
	plusAmount,
	rangeWords,
} from "./format";
import { dropped, type KeptRule, kept, type StatRule } from "./rule";
import { above, notSentinel } from "./shows";

const GEAR: readonly EntityKind[] = [
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
];
const WIELDED: readonly EntityKind[] = ["weapon", "gadget"];
const PASSIVE: readonly EntityKind[] = ["passive"];

/**
 * The game's own stat lines for gear boosts, TID_INFO_STAT.<column> in the
 * English texts: the label in sentence case, and whether the game writes a
 * plus sign ("+<VALUE_PERMILLE>%") or a bare share ("<VALUE_PERMILLE>%").
 */
const GAME_STAT_LINES: [column: string, label: string, signed: boolean][] = [
	["HealthBuffPermille", "Health boost", true],
	["DamageBuffPermille", "Damage boost", true],
	["DamageBuffPermilleBelow20", "Damage against low health enemies", true],
	["WeaponDamageBuffPermille", "Weapon damage", true],
	["SkillDamageBuffPermille", "Gadget damage", true],
	["PassiveDamageBuffPermille", "Passive damage", true],
	["PetDamageBuffPermille", "Pet damage", true],
	["PetHealthBuffPermille", "Pet health", true],
	["DamageReductionPermille", "Damage reduction", false],
	["AttackSpeedBuffPermille", "Weapon attack speed", true],
	["PetAttackSpeedBuffPermille", "Pet attack speed", true],
	["SpeedBuffPermille", "Movement speed", true],
	["MovementSpeedBuffPermilleAfterKill", "Movement speed after a kill", true],
	["CooldownReductionPermille", "Cooldown reduction", true],
	["DashCooldownReductionPermille", "Dash cooldown reduction", true],
	["ChanceToDodgePermille", "Dodge chance", true],
	["CriticalDamageChancePermille", "Critical chance", true],
	["CriticalWeaponChancePermille", "Weapon critical chance", false],
	["CriticalSpellChancePermille", "Gadget critical chance", true],
	["CriticalPassiveChancePermille", "Passive critical chance", true],
	["CriticalPetChancePermille", "Pet critical chance", true],
	["CriticalHealingChancePermille", "Healing critical chance", true],
	["HealingBuffPermille", "Healing boost", true],
	["HealingReceivedBuffPermille", "Healing received", true],
	[
		"HealingPerSecondPermilleWhileMounted",
		"Healing per second while riding",
		false,
	],
];

const gameStatLine = ([
	column,
	label,
	signed,
]: (typeof GAME_STAT_LINES)[number]): KeptRule =>
	kept(`gear.${column}`, GEAR, {
		format: signed ? permilleBoost : permilleShare,
		label,
		reason: `The game's own stat line TID_INFO_STAT.${column}; the column is in permille, shown as a percent like the game does.`,
		unit: "percent",
	});

/** A flat number a passive deals or heals, named after its game description. */
const passiveAmount = (
	column: string,
	label: string,
	description: string
): KeptRule =>
	kept(`gear.${column}`, PASSIVE, {
		format: amount,
		label,
		reason: `Set on one passive whose game description says it ${description}.`,
		unit: "hit points",
	});

/** gear.csv columns and the skill of player gear (tools/extract/src/import/gear.ts). */
export const GEAR_RULES: StatRule[] = [
	kept("skills.Damage", WIELDED, {
		format: amount,
		hint: "Damage of one hit.",
		label: "Damage",
		reason:
			"Damage of the gear's skill per hit; 68 to 2,319. The skills table writes 999 and 9999 (a mass stun, a metal detector, an event weapon) for a hit that ends anything; those are not shown. Real values reach 50,000 and are never all nines.",
		shows: notSentinel,
		sortLabel: "Most damage",
		unit: "hit points",
	}),
	kept("skills.Healing", WIELDED, {
		format: amount,
		label: "Healing",
		reason: "Healing of the gear's skill per hit (Vibe Shifter, Splash Heal).",
		unit: "hit points",
	}),
	kept("skills.CooldownMs", WIELDED, {
		format: msAsSeconds,
		label: "Cooldown",
		reason:
			'Wait between uses in milliseconds; the game shows it as "COOLDOWN: <s>s" (TID_INFO_STAT.Cooldown). The skills table writes 99999 and 999999 (13 rows) for a skill that never comes back; those are not shown. Real values reach 360,000 and are never all nines.',
		shows: notSentinel,
		unit: "seconds",
	}),
	kept("skills.AttackRange", ["weapon"], {
		format: rangeWords,
		hint: "Reach of the main attack.",
		label: "Range",
		reason:
			'The game\'s weapon texts say "close range" for every weapon at 200 to 270, "medium range" for the Hornbow at 400 and "long range" for every weapon at 500, so the value reads in those words. The skills table writes 999999 and 9999999 (mount race skills) for no limit; those are not shown. Real values reach 16,800 and are never all nines.',
		shows: notSentinel,
		unit: "close, medium or long",
	}),
	dropped(
		"skills.AttackRange",
		["gadget"],
		"Targeting distance in game units (100 to 2000); the gadget texts do not match it to words, and 2000 on self heals is not a reach."
	),
	kept("skills.AttackAngle", WIELDED, {
		format: degrees,
		hint: "How wide the attack sweeps.",
		label: "Attack arc",
		reason:
			'Width of the attack cone in degrees (20 to 120); Pepper Spray\'s "spray enemies in a cone" is 70.',
		unit: "degrees",
	}),
	kept("skills.ProjectileCount", WIELDED, {
		format: amount,
		label: "Projectiles per attack",
		reason:
			'Matches the game texts: Hornbow 3 ("Shoot 3 bolts"), Pepper Spray 8. One projectile is every plain attack, so 1 is not shown.',
		shows: above(1),
		unit: "projectiles",
	}),
	kept("skills.ChanneledAttackCount", WIELDED, {
		format: amount,
		label: "Shots per use",
		reason:
			'Matches the game texts: Smart Fireworks 5 ("launch 5 enemy-seeking Fireworks"), Multi Zapper 12 ("launch 12 Zaps"), Wolf Stick 3 ("Fire 3 attacks"). One shot is every plain use, so 1 is not shown. The skills table writes 999 (the retreat skill of a chicken) for no end; it is not shown. Real values reach 145 and are never all nines.',
		shows: (value) => above(1)(value) && notSentinel(value),
		unit: "shots",
	}),
	dropped(
		"skills.SummonedCount",
		WIELDED,
		"1 on both summoning gadgets; the description already says what it summons."
	),
	dropped(
		"skills.PushbackDistance",
		WIELDED,
		"Knockback in game units (65 or 100) with no unit the game shows."
	),
	dropped(
		"skills.StartCooldownMs",
		WIELDED,
		"Not set on any released gear; meaning cannot be confirmed."
	),
	dropped(
		"skills.ChargeCount",
		WIELDED,
		"Not set on any released gear; meaning cannot be confirmed."
	),
	dropped(
		"skills.MaxCharges",
		WIELDED,
		"Not set on any released gear; meaning cannot be confirmed."
	),
	kept("gear.HitsToExtraSkill", ["weapon"], {
		format: countOf("hit taken", "hits taken"),
		label: "Slam after",
		reason:
			'Lava Shield\'s text: "After you receive 15 hits from enemies, your next attack is an area slam"; 15 on both Lava Shields.',
		unit: "hits taken",
	}),
	dropped(
		"gear.InvisibleAfterNotAttackingMS",
		["weapon"],
		"3000 on Squid Blades only; its text describes a combo bar that fills while not attacking, not this timer, so the meaning cannot be confirmed."
	),
	passiveAmount(
		"HealPerHit",
		"Healing per hit",
		"heals you on every weapon attack"
	),
	passiveAmount(
		"AoeHealingPerHalfSecond",
		"Area healing every 0.5 s",
		"keeps healing you and nearby friendlies"
	),
	passiveAmount(
		"AoeDamagePerHalfSecond",
		"Area damage every 0.5 s",
		"deals constant area damage around you"
	),
	passiveAmount(
		"DeathExplosionDamage",
		"Explosion damage",
		"makes enemies you finish explode"
	),
	passiveAmount(
		"LightningDamagePerThreeSeconds",
		"Zap damage every 3 s",
		"zaps a random enemy every 3 seconds"
	),
	passiveAmount(
		"RetaliationDamage",
		"Revenge damage",
		"deals revenge damage every time you get hit"
	),
	passiveAmount(
		"DamagePerSpell",
		"Zap damage per gadget use",
		"zaps the closest enemy every time you use a gadget"
	),
	passiveAmount(
		"ExtraDamagePerHit",
		"Beam damage",
		"shoots a beam on a 20% chance per weapon hit"
	),
	passiveAmount(
		"ExtraDamagePerSpellHit",
		"Lightning damage",
		"shoots lightning on a 20% chance per gadget hit"
	),
	passiveAmount(
		"ExtraDamagePerAoeHit",
		"Lazer damage",
		"shoots a lazer beam on a 20% chance per weapon or pet hit"
	),
	passiveAmount(
		"ExtraHealingPerHit",
		"Extra healing",
		"heals more on a 20% chance"
	),
	kept("gear.HealthBuff", PASSIVE, {
		format: plusAmount,
		label: "Extra health",
		reason:
			"Healthy Snacks only (4,341); its text says it increases your total health pool.",
		unit: "hit points",
	}),
	dropped(
		"gear.CustomTimeValue",
		PASSIVE,
		"500 on Auto Zapper only; its text says it zaps every 3 seconds, so what this value times cannot be confirmed."
	),
	dropped(
		"gear.Range",
		PASSIVE,
		"Aura and zap radius in game units (100 to 700) with no unit the game shows."
	),
	...GAME_STAT_LINES.map(gameStatLine),
	kept("gear.EstimatedXpLevel", ["weapon", "gadget", "passive"], {
		format: hunterLevel,
		hint: "The hunter level the game plans for you to get this by.",
		label: "Unlocks around",
		reason:
			"The game's planned hunter level for the item (1 to 57); the importer also uses it to tell progression gear from the rest. 999 (two gadgets that never unlock) is not shown; real values reach 70. Set on the item's first row only, so it is a fact of the item and never a column of the levels table.",
		shows: notSentinel,
		unit: "hunter level",
		wholeItem: true,
	}),
	dropped("gear.Scale", GEAR, "Model size; 100 on every item that sets it."),
	dropped(
		"gear.Rarity",
		["upgradeCore"],
		"1 to 3, the same step the core's name already says (Charged, Overcharged, Megacharged)."
	),
];
