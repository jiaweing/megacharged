import type {
	EntityRef,
	MapMarker,
	ResolvedRef,
	Stat,
} from "@mocodb/game-data/entity";

import { showStat } from "@/lib/kind-style";

import type { Category, Fact } from "./model";

/**
 * How a marker of the game API lands on the map: its category, its group and
 * the lines of its card. Shared by the area maps (./atlas.ts) and the zones
 * (./stage-zones.ts).
 */

/** "kind:key", the id of a record in `linked`. */
export const refId = (ref: EntityRef): string => `${ref.kind}:${ref.key}`;

const TEST_PROP = /\btest\b/;
const QUEST_NPC = /^quest (.+)$/;
const TRADER = /^trader (.+)$/;
const GENERIC = /^generic (npc|interactionpoint) /;
const RIFT_DOOR = /^rift entrance/;
const DIGITS = /\s*\d+$/;

const titled = (text: string): string =>
	text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Landmarks come as prop names ("quest jax", "fast travel point"). This sorts
 * them into the panel's categories and gives each a readable name. Test props
 * are left off the map.
 */
function landmark(
	raw: string
): { cat: Category; glyph?: string; label: string } | undefined {
	const label = raw.trim().toLowerCase();
	if (TEST_PROP.test(label)) {
		return;
	}
	if (label.includes("chest")) {
		return { cat: "chest", label: "Chest" };
	}
	if (RIFT_DOOR.test(label)) {
		return { cat: "rift", label: "Rift entrance" };
	}
	if (label.includes("main quest post")) {
		return { cat: "quest", label: "Main quest post" };
	}
	const quest = QUEST_NPC.exec(label);
	if (quest?.[1]) {
		return { cat: "quest", label: `Quest: ${titled(quest[1])}` };
	}
	if (label.startsWith("fast travel point")) {
		return {
			cat: "travel",
			label: label.endsWith("broken")
				? "Fast travel point (broken)"
				: "Fast travel point",
		};
	}
	if (label.startsWith("teleport gate")) {
		return {
			cat: "travel",
			label: label.endsWith("coming soon")
				? "Teleport gate (coming soon)"
				: "Teleport gate",
		};
	}
	if (label === "moco station") {
		return { cat: "travel", label: "mo.co station" };
	}
	if (label === "viewpoint") {
		return { cat: "travel", label: "Viewpoint" };
	}
	const trader = TRADER.exec(label);
	if (trader?.[1]) {
		return {
			cat: "landmark",
			glyph: "traders",
			label: `Trader: ${titled(trader[1])}`,
		};
	}
	return {
		cat: "landmark",
		label: titled(label.replace(GENERIC, "").replace(DIGITS, "")),
	};
}

const TIMER = /spawn frequency sec$/i;
const AMBUSH = /^is ambush$/i;
/** Values longer than this read as a sentence and take the card's whole width. */
const WIDE_FROM_CHARS = 18;
const seconds = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** One card line; a long value takes the card's whole width. */
export const fact = (label: string, value: string): Fact =>
	value.length > WIDE_FROM_CHARS
		? { label, value, wide: true }
		: { label, value };

/** Marker stats as card lines; the spawn timer goes first. */
export function toFacts(stats: Stat[]): Fact[] {
	const facts: Fact[] = [];
	for (const stat of stats) {
		if (TIMER.test(stat.label) && typeof stat.value === "number") {
			facts.unshift({
				label: "Spawns every",
				lead: true,
				value: `${seconds.format(stat.value)}s`,
			});
			continue;
		}
		if (AMBUSH.test(stat.label)) {
			if (stat.value === true) {
				facts.push({ label: "Ambush", value: "Yes" });
			}
			continue;
		}
		const shown = showStat(stat);
		facts.push(fact(shown.label, shown.value));
	}
	return facts;
}

/** Singular names, to sit next to the game's own legend texts on a card. */
export const LANDMARK_NAMES = {
	chest: "Chest",
	landmark: "Landmark",
	quest: "Quest",
	rift: "Rift",
	travel: "Travel",
} as const;

export interface Sorted {
	cat: Category;
	/** Name of a legend sign that fits better than the one of the category. */
	glyph?: string;
	group: string;
	label: string;
	ref?: ResolvedRef;
}

export function sortMarker(
	marker: MapMarker,
	links: Record<string, ResolvedRef>
): Sorted | undefined {
	if (marker.layer === "poi") {
		const mark = landmark(marker.label);
		return mark
			? {
					cat: mark.cat,
					glyph: mark.glyph,
					group: `${mark.cat}:${mark.label}`,
					label: mark.label,
				}
			: undefined;
	}
	const ref = marker.ref ? links[refId(marker.ref)] : undefined;
	return {
		cat: marker.layer,
		group: marker.ref ? refId(marker.ref) : `${marker.layer}:${marker.label}`,
		label: marker.label,
		ref,
	};
}
