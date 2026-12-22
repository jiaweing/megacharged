import type { StillArt } from "@mocodb/game-data/art";
import type { CampaignAreaRole } from "@mocodb/game-data/entity";
import type { Point, Ring } from "@mocodb/game-data/geometry/ring";
import type { EntityKind } from "@mocodb/game-data/kinds";
import type { ZoneKind } from "@mocodb/game-data/zone";

import type { MarkerType } from "./marker-types";

/**
 * What the map app shows, in the shape the browser needs. Built on the server
 * from the game API (see ./atlas.ts) so the page ships no more than it draws.
 */

/**
 * Marker categories of the side panel, in the order they are listed. The
 * panel, the legend, the filters and the map all read this one table. The
 * last three are areas with a real shape (zones), drawn under the pins.
 */
export const CATEGORIES = [
	"boss",
	"campaignBoss",
	"monster",
	"event",
	"friendly",
	"chaosFog",
	"rift",
	"chest",
	"quest",
	"travel",
	"landmark",
	"fogArea",
	"questArea",
	"safeArea",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (value: string): value is Category =>
	(CATEGORIES as readonly string[]).includes(value);

/** The category of each zone kind of the game data (packages/game-data/src/zone.ts). */
export const ZONE_CATEGORY = {
	chaosFog: "fogArea",
	questArea: "questArea",
	safeZone: "safeArea",
} as const satisfies Record<ZoneKind, Category>;
export type ZoneCategory = (typeof ZONE_CATEGORY)[ZoneKind];

const ZONE_CATEGORIES: ReadonlySet<Category> = new Set(
	Object.values(ZONE_CATEGORY)
);

/** Is this category an area drawn as a shape, rather than a pin? */
export const isZoneCategory = (cat: Category): cat is ZoneCategory =>
	ZONE_CATEGORIES.has(cat);

/** A list of categories as text, for the address and the browser's storage. */
export const readCategories = (text: string | null | undefined): Category[] =>
	(text ?? "").split(",").filter(isCategory);

/** One line of a marker card, already formatted for reading. */
export interface Fact {
	label: string;
	/** The spawn timer leads the card. */
	lead?: boolean;
	value: string;
	/** A sentence rather than a number: it takes the card's whole width. */
	wide?: boolean;
}

export interface StageMarker {
	/** Painted spawn zone in tiles: minX, minY, maxX, maxY. */
	bounds?: [number, number, number, number];
	cat: Category;
	/** Index into the stage's fact sheets; markers of one spawn zone share a sheet. */
	f: number;
	/** Group id: the entity it spawns ("kind:key"), or "category:label" for landmarks. */
	g: string;
	/** Stable within the area, used in shared links. */
	id: string;
	label: string;
	/** On a story map: index into the stage's places, the area the marker is in. */
	p?: number;
	/**
	 * Position in tiles from the top left corner. For a zone: its label point,
	 * the inside spot furthest from the edge.
	 */
	x: number;
	y: number;
	/** A zone, not a pin: index into the stage's zones, where its shape is. */
	z?: number;
}

/**
 * The shape of one zone, in tiles from the top left corner of the map. Its
 * name, card and filters live on the marker that points at it (`z`).
 */
export interface StageZone {
	/** Set instead of `rings` when the game data gives the zone as a circle. */
	circle?: { r: number; x: number; y: number };
	kind: ZoneKind;
	/** Outer rings and holes as flat x, y lists, filled with the even-odd rule. */
	rings: Ring[];
	/** Distance from the label point to the nearest edge, in tiles. */
	room: number;
}

/** One area of a story map, where the campaign layout puts it. */
export interface StagePlace {
	/** The game's number of the area in its campaign. */
	code: number;
	ground: Ground;
	/** Size in tiles on the story map. */
	h: number;
	/** The inside point of `outline` furthest from its edge, in tiles on the story map. */
	label?: Point;
	name: string;
	/**
	 * Where the game writes the area's name on its campaign map, in tiles on
	 * the story map: beside the area, so the plate goes on the area's ground
	 * nearest to it (./plate-spots.ts).
	 */
	nameSpot?: Point;
	/** Its place in the story (1 for the first area), when the data has it. */
	order?: number;
	/**
	 * The area's walkable ground on the story map, in tiles: outer rings and
	 * holes, even-odd. The area is drawn as this shape and named on it; without
	 * it the area has no outline and no plate.
	 */
	outline?: Ring[];
	/** Address value of the area's own map. */
	param: string;
	/** In the story: a main area, an in-between part map, or the final area. */
	role?: CampaignAreaRole;
	w: number;
	/** Top left corner in tiles on the story map. */
	x: number;
	y: number;
}

/** A path of a story map: a teleport link between two of its places, gate to gate. */
export interface StoryRoute {
	/** Indices into `places`. */
	from: number;
	/** The two ends in tiles on the story map: the link's gates, else the two areas' label points. */
	points: [Point, Point];
	to: number;
}

/** One sign of the game's own map legend. */
export interface Glyph {
	/** The sign's name in the art API without "glyph-", such as "teleport-camapign". */
	name: string;
	/** One-colour signs are drawn in the ink colour of their category. */
	tint: boolean;
	url: string;
}

/** Everything on the map that shares a name: one monster, one kind of landmark. */
export interface StageGroup {
	cat: Category;
	count: number;
	/** The database entry behind the group, when it has one. */
	entry?: { kind: EntityKind; slug: string };
	/** The game's map sign of the group's type (./marker-types.ts), shown when it has no icon of its own. */
	glyph?: Glyph;
	/** The game's own icon of the thing that spawns here. */
	iconUrl?: string;
	id: string;
	name: string;
	/**
	 * Set on an unplaced group when all of it is random map events
	 * (battle_scenes.RandomEvent1 to RandomEvent6): the game rolls it now and
	 * then, at no fixed spot.
	 */
	random?: true;
	/**
	 * Still of the 3D model of the thing that spawns here, when it has one:
	 * lists of the map show it in place of the icon or the sign.
	 */
	still?: StillArt;
	/** Its row of the marker type table, where its sign and category come from. */
	type: MarkerType;
}

/** The picture under the markers. */
export interface Ground {
	/** The API path of the map art and its width in pixels, for its smaller sizes (./ground-src.ts). */
	art?: { path: string; width: number };
	/** Real map art, when the API has it. Drawn over the whole tile grid. */
	artUrl?: string;
	/**
	 * The map's data is flipped top to bottom to face the way the game shows
	 * it (./story-shift.ts): these pictures are drawn flipped in their box.
	 */
	flipped?: boolean;
	/** Layout mask of the walkable ground, cut from the game's tile grid. */
	maskUrl?: string;
}

export interface Stage {
	campaign?: string;
	/** Scenic picture of the place from the game, when the API has it. */
	coverUrl?: string;
	/** The database entry of the place itself. */
	entry: { kind: EntityKind; slug: string };
	/** Fact sheets, each used by one or more markers. */
	facts: Fact[][];
	/** The sign of each category row: the sign of its lead type (./marker-types.ts), when the API has it. */
	glyphs: Partial<Record<Category, Glyph>>;
	ground: Ground;
	groups: StageGroup[];
	/** Height in tiles. */
	height: number;
	/** Category names; the first five come from the game's own map legend. */
	legend: Record<Category, string>;
	/**
	 * Set when `markers` holds only the first view's markers: the fingerprint
	 * (lib/map/seed-markers.ts stageSig) of the full stage, which the rest of
	 * the markers must match when they load.
	 */
	markerSig?: string;
	markers: StageMarker[];
	name: string;
	/** Value of the map in the address: an area slug, "rift:" or "dojo:" and that record's slug, or "campaign:" and a campaign slug. */
	param: string;
	/**
	 * A story map: every area of a campaign at its place on the campaign
	 * layout, with all their markers on one map. Absent on an area's own map.
	 */
	places?: StagePlace[];
	/** The paths between `places` on a story map. */
	routes?: StoryRoute[];
	/**
	 * Pins per category that stand on a spot another pin of the category
	 * already holds: the creatures of a spawn zone that can spawn more than
	 * one. The legend counts the spot once.
	 */
	shared?: Partial<Record<Category, number>>;
	/**
	 * Things the game data names for this place without a spot on the map, such
	 * as the swatches of a level's zone key. Listed in the panel, never pinned.
	 */
	unplaced: StageGroup[];
	variant?: string;
	/** Width in tiles. */
	width: number;
	world?: string;
	/** Shapes of the zones; each zone is also a marker with `z` set. */
	zones: StageZone[];
}

export interface AtlasArea {
	/** Scenic picture of the area from the game, when the API has it. */
	coverUrl?: string;
	key: string;
	name: string;
	slug: string;
	thumbUrl: string;
	/** "Campaign", "Tutorial" and so on, for areas that share a name. */
	variant?: string;
}

export interface AtlasWorld {
	areas: AtlasArea[];
	/** The game's badge of the world, when the API has it. */
	iconUrl?: string;
	name: string;
	slug: string;
}

export interface AtlasCampaignStop {
	area: AtlasArea;
	/** The outline of the area's top-down map base (./ground-src.ts), small enough for a card. */
	artUrl: string;
	code: number;
	/** Flipped with its campaign's map (./story-shift.ts): its pictures are drawn flipped. */
	flipped?: boolean;
	height: number;
	/**
	 * Its step in the story (1 for the first area), when the data has it: the
	 * number the area carries wherever it is numbered, as on its plate of the
	 * story map (./plate-spots.ts, plateNumber); else the game's `code`.
	 */
	order?: number;
	width: number;
	x: number;
	y: number;
}

/** The number a campaign's area is shown with: its story step, else the game's area code. */
export const stopNumber = (
	stop: Pick<AtlasCampaignStop, "code" | "order">
): number => stop.order ?? stop.code;

export interface AtlasCampaign {
	/** Pairs of area slugs joined by a path. */
	links: [string, string][];
	name: string;
	slug: string;
	stops: AtlasCampaignStop[];
}

export interface Atlas {
	campaigns: AtlasCampaign[];
	/** Address value of the map the home page opens with: the first campaign's story map. */
	defaultArea?: string;
	/** A single area to open when the default map cannot be built. */
	fallbackArea?: string;
	gameVersion?: string;
	worlds: AtlasWorld[];
}

/** The part of a shared link that says where the map looks. */
export interface ViewState {
	/** Centre of the screen in tiles. */
	x: number;
	y: number;
	/** Zoom, where 1 fits the whole area on screen. */
	z: number;
}

export interface LinkState {
	area?: string;
	focus?: string;
	/** Categories shown one pin per marker, with no count bubbles. Absent: the reader's own choice. */
	loose?: Category[];
	marker?: string;
	off: Category[];
	/** Things (group ids) switched off one by one inside a category that is on. */
	offItems?: string[];
	/** The panel shows the daily jobs of the map ("t=jobs"), not its legend. */
	tab?: "jobs";
	view?: ViewState;
}

type Query = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | undefined =>
	Array.isArray(value) ? value[0] : value;

const finite = (value: string | undefined): number | undefined => {
	if (value === undefined || value === "") {
		return;
	}
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
};

/** Group ids from repeated `xo` parameters; an id can hold any character. */
const readItems = (
	value: string | string[] | undefined
): string[] | undefined => {
	const items = (Array.isArray(value) ? value : [value]).filter(
		(item): item is string => Boolean(item)
	);
	return items.length > 0 ? items : undefined;
};

/** Reads the map state out of the page's query string. */
export function readLink(query: Query): LinkState {
	const x = finite(first(query.x));
	const y = finite(first(query.y));
	const z = finite(first(query.z));
	return {
		area: first(query.a) || undefined,
		focus: first(query.f) || undefined,
		loose:
			first(query.ng) === undefined
				? undefined
				: readCategories(first(query.ng)),
		marker: first(query.m) || undefined,
		off: readCategories(first(query.off)),
		offItems: readItems(query.xo),
		tab: first(query.t) === "jobs" ? "jobs" : undefined,
		view:
			x !== undefined && y !== undefined && z !== undefined && z > 0
				? { x, y, z }
				: undefined,
	};
}

const round = (value: number, digits: number): string =>
	String(Number(value.toFixed(digits)));

/** The query string of a map view, without the leading question mark. */
export function writeLink(state: LinkState): string {
	const params = new URLSearchParams();
	if (state.area) {
		params.set("a", state.area);
	}
	if (state.focus) {
		params.set("f", state.focus);
	}
	if (state.marker) {
		params.set("m", state.marker);
	}
	if (state.off.length > 0) {
		params.set("off", state.off.join(","));
	}
	for (const item of state.offItems ?? []) {
		params.append("xo", item);
	}
	if (state.loose && state.loose.length > 0) {
		params.set("ng", state.loose.join(","));
	}
	if (state.tab) {
		params.set("t", state.tab);
	}
	if (state.view) {
		params.set("x", round(state.view.x, 1));
		params.set("y", round(state.view.y, 1));
		params.set("z", round(state.view.z, 2));
	}
	return params.toString();
}

/**
 * The map state of the address bar, over the one the page was rendered for.
 * The map writes its picked pin, focus, tab and view into the address with
 * `replaceState`, which the router never sees: Back from another page brings
 * the page back as it was first rendered, without them. When the address
 * names the open map, what it says wins; else the page's own link stands
 * (a bare address, or a map that no longer exists). Pure.
 */
export function addressLink(
	served: LinkState,
	search: string,
	area: string
): LinkState {
	const params = new URLSearchParams(search);
	const query: Query = {};
	for (const key of params.keys()) {
		const values = params.getAll(key);
		query[key] = values.length > 1 ? values : values[0];
	}
	const here = readLink(query);
	if (here.area !== area) {
		return served;
	}
	return {
		...served,
		focus: here.focus,
		marker: here.marker,
		tab: here.tab,
		view: here.view,
	};
}

/** Link to the map with one area open, and optionally one thing picked out. */
export const mapHref = (
	area: string,
	focus?: string
): { pathname: "/"; query: Record<string, string> } => ({
	pathname: "/",
	query: focus ? { a: area, f: focus } : { a: area },
});

/** A database entry a page links to. */
export interface EntryLink {
	kind: EntityKind;
	name: string;
	slug: string;
}
