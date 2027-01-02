import {
	type EntityKind,
	KIND_INFO,
	kindFromPath,
} from "@mocodb/game-data/kinds";
import type { Route } from "next";

/**
 * What the one map screen shows beside the map, read from the path alone:
 * "/" is the map with its legend, "/db" the browse index, "/db/bosses" one
 * kind as a list and "/db/bosses/big-red" one record; "/patches" is the list
 * of game versions and "/patches/14.4.0" one of them. The query string stays
 * the map's own (which map, what is picked, where it looks), so every state
 * of the screen has one address and every old database address still opens.
 */
export type PanelRoute =
	| { view: "map" }
	| { view: "browse" }
	| { kind: EntityKind; view: "kind" }
	| { kind: EntityKind; slug: string; view: "record" }
	| { view: "versions" }
	| { version: string; view: "version" };

const BROWSE = "/db";
const VERSIONS = "/patches";

export function readPanelPath(pathname: string): PanelRoute {
	const [root, kindPath, slug] = pathname.split("/").filter(Boolean);
	if (root === "patches") {
		return kindPath
			? { version: decodeURIComponent(kindPath), view: "version" }
			: { view: "versions" };
	}
	if (root !== "db") {
		return { view: "map" };
	}
	const kind = kindPath ? kindFromPath(kindPath) : undefined;
	if (!kind) {
		return { view: "browse" };
	}
	return slug
		? { kind, slug: decodeURIComponent(slug), view: "record" }
		: { kind, view: "kind" };
}

export function panelPath(route: PanelRoute): string {
	if (route.view === "map") {
		return "/";
	}
	if (route.view === "browse") {
		return BROWSE;
	}
	if (route.view === "versions") {
		return VERSIONS;
	}
	if (route.view === "version") {
		return `${VERSIONS}/${encodeURIComponent(route.version)}`;
	}
	const base = `${BROWSE}/${KIND_INFO[route.kind].path}`;
	return route.view === "kind"
		? base
		: `${base}/${encodeURIComponent(route.slug)}`;
}

/**
 * An address with the query string a page was opened with, so a redirect
 * keeps the map's own state (which map, what is picked, where it looks).
 */
export function withQuery(
	path: string,
	query: Record<string, string | string[] | undefined>
): Route {
	const asked = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		for (const item of [value].flat()) {
			if (item !== undefined) {
				asked.append(key, item);
			}
		}
	}
	return (asked.size > 0 ? `${path}?${asked}` : path) as Route;
}

/** True on the addresses the map screen answers; it draws its own top bar there. */
export const isScreenPath = (pathname: string): boolean =>
	pathname === "/" ||
	[BROWSE, VERSIONS].some(
		(base) => pathname === base || pathname.startsWith(`${base}/`)
	);

/**
 * The groups every list of kinds uses: the browse index, the search
 * results and the legend. Kinds inside a group are in reading order.
 */
export const KIND_GROUPS = [
	{
		id: "places",
		kinds: ["world", "area", "rift", "dojo", "landmark", "campaign"],
		label: "Places",
	},
	{
		id: "creatures",
		kinds: ["boss", "monster", "friendly"],
		label: "Creatures",
	},
	{
		id: "gear",
		kinds: ["weapon", "gadget", "passive", "upgradeCore", "mutation"],
		label: "Gear",
	},
	{
		id: "story",
		kinds: ["questline", "storyQuest", "event"],
		label: "Story",
	},
	{ id: "items", kinds: ["material"], label: "Items" },
	{
		id: "cosmetics",
		kinds: ["weaponSkin", "outfit", "ride", "emote", "title"],
		label: "Cosmetics",
	},
] as const satisfies readonly {
	id: string;
	kinds: readonly EntityKind[];
	label: string;
}[];

export type KindGroup = (typeof KIND_GROUPS)[number];

export const groupOfKind = (kind: EntityKind): KindGroup =>
	KIND_GROUPS.find((group) =>
		(group.kinds as readonly EntityKind[]).includes(kind)
	) ?? KIND_GROUPS[0];
