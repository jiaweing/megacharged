import type { Stat } from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import {
	entityHref as siteEntityHref,
	kindHref as siteKindHref,
} from "@mocodb/game-data/site";
import {
	BikeIcon,
	BombIcon,
	BookOpenIcon,
	CpuIcon,
	DumbbellIcon,
	FlagIcon,
	GemIcon,
	GlobeIcon,
	HeartHandshakeIcon,
	type LucideIcon,
	MapPinnedIcon,
	OrbitIcon,
	PaintbrushIcon,
	PawPrintIcon,
	ScrollTextIcon,
	ShieldIcon,
	ShirtIcon,
	SirenIcon,
	SkullIcon,
	SwordsIcon,
} from "lucide-react";

export type Tone = "chaos" | "orange" | "mint" | "navy" | "amber" | "blue";

export interface KindStyle {
	/** One line on what the shelf holds. */
	blurb: string;
	icon: LucideIcon;
	/** Classes for the tilted icon tile. */
	tile: string;
	tone: Tone;
}

const TILE: Record<Tone, string> = {
	amber: "bg-moco-gold text-moco-plum",
	blue: "bg-moco-blue text-white",
	chaos: "bg-moco-chaos text-moco-chaos-ink",
	mint: "bg-moco-cyan text-moco-plum",
	navy: "bg-moco-plum text-moco-cyan dark:bg-moco-cyan dark:text-moco-plum",
	orange: "bg-moco-orange text-white",
};

/** The sign of a kind drawn on the dark picture plate, in the kind's colour. */
export const PLATE_INK: Record<Tone, string> = {
	amber: "text-moco-gold",
	blue: "text-moco-blue",
	chaos: "text-moco-chaos",
	mint: "text-moco-cyan",
	navy: "text-moco-cyan",
	orange: "text-moco-orange",
};

const style = (tone: Tone, icon: LucideIcon, blurb: string): KindStyle => ({
	blurb,
	icon,
	tile: TILE[tone],
	tone,
});

export const KIND_STYLE: Record<EntityKind, KindStyle> = {
	area: style("mint", MapPinnedIcon, "Open areas with every spawn on the map."),
	boss: style(
		"orange",
		SkullIcon,
		"The big ones, their stats and where they turn up."
	),
	campaign: style(
		"blue",
		FlagIcon,
		"Story campaigns and how their areas link up."
	),
	dojo: style("orange", DumbbellIcon, "Mo.co Dojo training challenges."),
	event: style("orange", SirenIcon, "Map events like invasions and escorts."),
	friendly: style(
		"mint",
		HeartHandshakeIcon,
		"Spirits, researchers and other friends you protect, escort or fight beside."
	),
	gadget: style("amber", BombIcon, "Gadgets, cooldowns and damage."),
	material: style(
		"amber",
		GemIcon,
		"Materials creatures drop, and who drops them."
	),
	monster: style("chaos", PawPrintIcon, "Every chaos monster and its stats."),
	outfit: style(
		"amber",
		ShirtIcon,
		"Outfits you can wear, in 3D, and how to get them."
	),
	passive: style("navy", ShieldIcon, "Passives you can slot in."),
	questline: style("chaos", ScrollTextIcon, "Questlines step by step."),
	ride: style(
		"amber",
		BikeIcon,
		"Rides you can travel on, in 3D, and how to get them."
	),
	rift: style("blue", OrbitIcon, "Rifts and arenas with their time limits."),
	storyQuest: style(
		"chaos",
		BookOpenIcon,
		"Story quests step by step, with their places."
	),
	upgradeCore: style("navy", CpuIcon, "Upgrade cores and what they change."),
	weapon: style("amber", SwordsIcon, "Weapons with damage and range."),
	weaponSkin: style(
		"amber",
		PaintbrushIcon,
		"Weapon skins and their golden variants, in 3D."
	),
	world: style("navy", GlobeIcon, "The worlds and the areas inside them."),
};

/** Order of the shelves on the home page and the database. */
export const SHELF_ORDER: EntityKind[] = [
	"boss",
	"monster",
	"friendly",
	"material",
	"area",
	"rift",
	"dojo",
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
	"weaponSkin",
	"outfit",
	"ride",
	"questline",
	"storyQuest",
	"event",
	"world",
	"campaign",
];

/* The address formulas live with the sitemap's page list in game-data, so
   the links and the sitemap cannot drift apart. */
export const kindHref = (kind: EntityKind) => siteKindHref(kind);

export const entityHref = (kind: EntityKind, slug: string) =>
	siteEntityHref(kind, slug);

/** What a kind list holds, for its search result and share card. */
export const kindDescription = (kind: EntityKind) =>
	`Every released ${KIND_INFO[kind].label.toLowerCase()} in mo.co. ${KIND_STYLE[kind].blurb}`;

const MS_SUFFIX = / ms$/i;
const SECONDS_SUFFIX = / (in )?sec(onds)?$/i;
const PERCENT_SUFFIX = / percent$/i;

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export interface ShownStat {
	label: string;
	source: string;
	value: string;
}

/** A stat as shown on a page: milliseconds become seconds, percents get a sign. */
/** "Stage2 health" reads "Stage 2 health": the game's column names run words and numbers together. */
const spaceNumbers = (label: string) => label.replace(/([a-z])(\d)/gi, "$1 $2");

export function showStat(stat: Stat): ShownStat {
	const shown = showStatRaw(stat);
	return { ...shown, label: spaceNumbers(shown.label) };
}

function showStatRaw(stat: Stat): ShownStat {
	const { label, source, value } = stat;
	if (typeof value === "boolean") {
		return { label, source, value: value ? "Yes" : "No" };
	}
	if (typeof value === "string") {
		return { label, source, value };
	}
	if (MS_SUFFIX.test(label)) {
		return {
			label: label.replace(MS_SUFFIX, ""),
			source,
			value: `${number.format(value / 1000)}s`,
		};
	}
	if (SECONDS_SUFFIX.test(label)) {
		return {
			label: label.replace(SECONDS_SUFFIX, ""),
			source,
			value: `${number.format(value)}s`,
		};
	}
	if (PERCENT_SUFFIX.test(label)) {
		return {
			label: label.replace(PERCENT_SUFFIX, ""),
			source,
			value: `${number.format(value)}%`,
		};
	}
	return { label, source, value: number.format(value) };
}

/**
 * The stat to lead a card with: damage for gear, else the first number.
 * Creatures (their stats carry "Health") get none: that health is the game
 * table's base value, half the bosses share the same one, and their other
 * numbers differ from creature to creature, so no one stat lines a list up.
 */
export function leadStat(stats: Stat[] | undefined): Stat | undefined {
	if (!stats || stats.some((s) => s.label === "Health")) {
		return;
	}
	return (
		stats.find((s) => s.label === "Damage") ??
		stats.find((s) => typeof s.value === "number") ??
		stats[0]
	);
}
