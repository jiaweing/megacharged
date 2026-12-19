import type {
	EntityRef,
	MapMarker,
	ResolvedRef,
	Stat,
} from "@mocodb/game-data/entity";
import { showValue } from "@mocodb/game-data/stats/registry";

import { showStat } from "@/lib/kind-style";

import {
	MARKER_TYPES,
	type MarkerType,
	type MarkerTypeDef,
	signOf,
} from "./marker-types";
import type { Category, Fact, Glyph, StageGroup } from "./model";

/**
 * How a marker of the game API lands on the map: its type, category and group
 * and the lines of its card. Shared by the area maps (./atlas.ts) and the
 * zones (./stage-zones.ts).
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
 * Readable names of the generic props whose prefab name runs words together,
 * in the game's own words (localization/en.json, 14.4.0):
 * - sacredsite: the sites of TID_c01_m02_questline_3 "THE SACRED SITES"
 *   ("Restore the first sacred site", TID_c01_m02_quest_1_5_Spirit_1011_3_journal);
 * - findjax: TID_c01_m04_encounters_collect_JaxResources "Find Jax".
 */
const PROP_NAMES: Record<string, string> = {
	findjax: "Find Jax",
	sacredsite: "Sacred site",
};

/**
 * Landmarks come as prop names ("quest jax", "fast travel point"). This sorts
 * them into the marker types (./marker-types.ts) and gives each a readable
 * name. Test props are left off the map.
 */
export function landmark(
	raw: string
): { label: string; type: MarkerType } | undefined {
	const label = raw.trim().toLowerCase();
	if (TEST_PROP.test(label)) {
		return;
	}
	if (label.includes("chest")) {
		return { label: "Chest", type: "chest" };
	}
	if (RIFT_DOOR.test(label)) {
		return { label: "Rift entrance", type: "riftEntrance" };
	}
	if (label.includes("main quest post")) {
		return { label: "Main quest post", type: "mainQuestPost" };
	}
	const quest = QUEST_NPC.exec(label);
	if (quest?.[1]) {
		return { label: `Quest: ${titled(quest[1])}`, type: "questGiver" };
	}
	if (label.startsWith("fast travel point")) {
		return label.endsWith("broken")
			? { label: "Fast travel point (broken)", type: "fastTravelLocked" }
			: { label: "Fast travel point", type: "fastTravel" };
	}
	if (label.startsWith("teleport gate")) {
		// the game names a gate it has not opened yet "coming soon"; on the map it is locked
		return label.endsWith("coming soon")
			? { label: "Teleport gate (locked)", type: "teleportGateLocked" }
			: { label: "Teleport gate", type: "teleportGate" };
	}
	if (label === "moco station") {
		return { label: "mo.co station", type: "mocoStation" };
	}
	if (label === "viewpoint") {
		return { label: "Viewpoint", type: "viewpoint" };
	}
	const trader = TRADER.exec(label);
	if (trader?.[1]) {
		return { label: `Trader: ${titled(trader[1])}`, type: "trader" };
	}
	const generic = GENERIC.exec(label)?.[1];
	let type: MarkerType = "landmark";
	if (generic === "npc") {
		type = "npc";
	} else if (generic === "interactionpoint") {
		type = "interactionPoint";
	}
	const name = label.replace(GENERIC, "").replace(DIGITS, "");
	return { label: PROP_NAMES[name] ?? titled(name), type };
}

/** Values longer than this read as a sentence and take the card's whole width. */
const WIDE_FROM_CHARS = 18;
/** Game table columns of a map's spawn zones; the stat registry decides each one. */
const ZONE_TABLE = "zones.";
const SPAWN_TIMER = "zones.NPCSpawnFrequencySec";
/**
 * Map script values a card may show as they are. The encounter number, its
 * spawner count and its "energy cost" are left out: the game's texts never
 * show a player any of them, so their meaning cannot be confirmed.
 */
const SCRIPT_FACTS = new Set(["map script quests"]);
/** The other creatures of a spawn zone that can spawn more than one; the stat registry words it. */
const SHARED_SPOT = "map shared spot";

/** One card line; a long value takes the card's whole width. */
export const fact = (label: string, value: string): Fact =>
	value.length > WIDE_FROM_CHARS
		? { label, value, wide: true }
		: { label, value };

/**
 * Marker stats as card lines; the spawn timer goes first. A game table
 * column shows only when the stat registry keeps it (in its plain label and
 * unit); stats the map scripts give a label of their own show as they are.
 */
export function toFacts(stats: Stat[]): Fact[] {
	const facts: Fact[] = [];
	for (const stat of stats) {
		if (!(stat.source.startsWith(ZONE_TABLE) || stat.source === SHARED_SPOT)) {
			if (SCRIPT_FACTS.has(stat.source)) {
				const shown = showStat(stat);
				facts.push(fact(shown.label, shown.value));
			}
			continue;
		}
		// Zone columns are kept or dropped the same for areas and rifts.
		const shown = showValue("area", stat.source, stat.value, "marker");
		if (!shown) {
			continue;
		}
		if (stat.source === SPAWN_TIMER) {
			facts.unshift({ label: shown.label, lead: true, value: shown.value });
		} else {
			facts.push(fact(shown.label, shown.value));
		}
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
	group: string;
	label: string;
	ref?: ResolvedRef;
	type: MarkerType;
}

export function sortMarker(
	marker: MapMarker,
	links: Record<string, ResolvedRef>
): Sorted | undefined {
	if (marker.layer === "poi") {
		const mark = landmark(marker.label);
		if (!mark) {
			return;
		}
		const { cat } = MARKER_TYPES[mark.type];
		return {
			cat,
			group: `${cat}:${mark.label}`,
			label: mark.label,
			type: mark.type,
		};
	}
	const ref = marker.ref ? links[refId(marker.ref)] : undefined;
	return {
		cat: MARKER_TYPES[marker.layer].cat,
		group: marker.ref ? refId(marker.ref) : `${marker.layer}:${marker.label}`,
		label: marker.label,
		ref,
		type: marker.layer,
	};
}

/**
 * The id of the group a thing of `type` joins: the thing's own id, unless that
 * id already holds a thing of another type (a record that is a boss on one map
 * and a campaign boss on another, both on one story map). One group never
 * spans two legend rows.
 */
export const groupIdFor = (
	id: string,
	type: MarkerType,
	known: (id: string) => StageGroup | undefined
): string => {
	const taken = known(id);
	return taken && taken.type !== type ? `${id}#${type}` : id;
};

/**
 * The group a first marker opens: what it is, the picture it goes by and its
 * row of the type table. `iconUrl` is the thing's own game icon, when it has
 * one and its type shows own icons; `still` is the still of its 3D model.
 */
export const toGroup = (
	sorted: Sorted,
	byName: ReadonlyMap<string, Glyph>,
	iconUrl: string | undefined
): StageGroup => ({
	cat: sorted.cat,
	count: 1,
	entry: sorted.ref
		? { kind: sorted.ref.kind, slug: sorted.ref.slug }
		: undefined,
	glyph: signOf(sorted.type, byName),
	iconUrl: (MARKER_TYPES[sorted.type] as MarkerTypeDef).ownIcon
		? iconUrl
		: undefined,
	id: sorted.group,
	name: sorted.ref?.name ?? sorted.label,
	still: sorted.ref?.still,
	type: sorted.type,
});
