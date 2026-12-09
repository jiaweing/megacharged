import { KIND_INFO } from "@mocodb/game-data/kinds";
import {
	clockTime,
	hardestTarget,
	TARGET_KINDS,
	TARGET_MEASURES,
	type TargetKind,
	type TargetPlace,
	targetWeapons,
} from "@mocodb/game-data/targets";
import { timeLimitLabel } from "@mocodb/game-data/text";

/**
 * What the /leaderboards board does with the places of GET /api/targets:
 * search, the kind filter, the groups (rifts by world, dojos by the weapon
 * whose mastery their time goals count for) and the sort inside a group.
 * Pure, so the page and its tests share it.
 */

export type BoardSort = "name" | "hardest" | "limit";

export const BOARD_SORTS: readonly { label: string; value: BoardSort }[] = [
	{ label: "Name", value: "name" },
	{ label: "Hardest goal first", value: "hardest" },
	{ label: "Shortest time limit", value: "limit" },
];

export type KindFilter = TargetKind | "all";

export interface PlaceGroup {
	/** "World" or "Weapon": what the group's places share. */
	by: "Weapon" | "World";
	id: string;
	/** The world or weapon name; undefined for places without one. */
	label?: string;
	places: TargetPlace[];
	/** The world's record, for a link; weapons have none. */
	worldSlug?: string;
}

export interface KindSection {
	groups: PlaceGroup[];
	kind: TargetKind;
	/** Places of the kind in the section, after the search. */
	total: number;
}

const WORDS = /\s+/;

/** Everything a search can match on one place: names, variant, world and weapons. */
const haystack = (place: TargetPlace): string =>
	[
		place.name,
		place.variant ?? "",
		place.world?.name ?? "",
		...targetWeapons(place.targets),
	]
		.join(" ")
		.toLowerCase();

/** Places whose names hold every word of the query, of the asked kind. */
export function filterPlaces(
	places: readonly TargetPlace[],
	query: string,
	kind: KindFilter
): TargetPlace[] {
	const words = query.trim().toLowerCase().split(WORDS).filter(Boolean);
	return places.filter(
		(place) =>
			(kind === "all" || place.kind === kind) &&
			words.every((word) => haystack(place).includes(word))
	);
}

/** How many places of each kind there are, for the filter buttons. */
export const kindCounts = (
	places: readonly TargetPlace[]
): Record<KindFilter, number> => ({
	all: places.length,
	dojo: places.filter((place) => place.kind === "dojo").length,
	rift: places.filter((place) => place.kind === "rift").length,
});

const LABEL_PARTS = ", ";

/**
 * The line under a place's name: its variant and its run's time limit. The
 * importer labels same-name scenes whose limits differ with the limit ("2
 * min"); that part is left out here, where the limit is written in full.
 */
export function placeSubline(place: TargetPlace): string | undefined {
	const limit =
		place.timeLimit === undefined ? undefined : timeLimitLabel(place.timeLimit);
	const parts = [
		...(place.variant ?? "")
			.split(LABEL_PARTS)
			.filter((part) => part !== "" && part !== limit),
		...(place.timeLimit === undefined
			? []
			: [`Time limit ${clockTime(place.timeLimit)}`]),
	];
	return parts.length > 0 ? parts.join(LABEL_PARTS) : undefined;
}

/** "7 rifts and 44 dojos": how many places of each kind have goals, kinds without any left out. */
export function placesSummary(places: readonly TargetPlace[]): string {
	const counts = kindCounts(places);
	return TARGET_KINDS.filter((kind) => counts[kind] > 0)
		.map((kind) => {
			const info = KIND_INFO[kind];
			const word = counts[kind] === 1 ? info.label : info.plural;
			return `${counts[kind]} ${word.toLowerCase()}`;
		})
		.join(" and ");
}

const byName = (a: TargetPlace, b: TargetPlace): number =>
	a.name.localeCompare(b.name) ||
	(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
		numeric: true,
	});

/**
 * The hardest goal of a place as a number that sorts hardest first: score
 * goals by their highest points, then time goals by their shortest time.
 */
function hardness(place: TargetPlace): [number, number] {
	for (const [index, measure] of TARGET_MEASURES.entries()) {
		const hardest = hardestTarget(place.targets, measure);
		if (hardest) {
			return [index, measure === "score" ? -hardest.value : hardest.value];
		}
	}
	return [TARGET_MEASURES.length, 0];
}

const SORTERS: Record<BoardSort, (a: TargetPlace, b: TargetPlace) => number> = {
	hardest: (a, b) => {
		const [measureA, valueA] = hardness(a);
		const [measureB, valueB] = hardness(b);
		return measureA - measureB || valueA - valueB || byName(a, b);
	},
	limit: (a, b) =>
		(a.timeLimit ?? Number.POSITIVE_INFINITY) -
			(b.timeLimit ?? Number.POSITIVE_INFINITY) || byName(a, b),
	name: byName,
};

export const sortPlaces = (
	places: readonly TargetPlace[],
	sort: BoardSort
): TargetPlace[] => [...places].sort(SORTERS[sort]);

/** A dojo goes by its weapon when its goals name one, every other place by its world. */
function groupOf(
	place: TargetPlace
): Omit<PlaceGroup, "places"> & { id: string } {
	const weapon = place.kind === "dojo" ? targetWeapons(place.targets)[0] : "";
	if (weapon) {
		return { by: "Weapon", id: `weapon:${weapon}`, label: weapon };
	}
	return {
		by: "World",
		id: `world:${place.world?.key ?? ""}`,
		label: place.world?.name,
		worldSlug: place.world?.slug,
	};
}

/**
 * The board's sections: one per kind that has places, each with its groups
 * in name order (places without a world or weapon last), each group sorted.
 */
export function boardSections(
	places: readonly TargetPlace[],
	sort: BoardSort
): KindSection[] {
	return TARGET_KINDS.flatMap((kind) => {
		const ofKind = places.filter((place) => place.kind === kind);
		if (ofKind.length === 0) {
			return [];
		}
		const groups = new Map<string, PlaceGroup>();
		for (const place of ofKind) {
			const head = groupOf(place);
			const group = groups.get(head.id) ?? { ...head, places: [] };
			group.places.push(place);
			groups.set(head.id, group);
		}
		return [
			{
				groups: [...groups.values()]
					.sort(
						(a, b) =>
							Number(a.label === undefined) - Number(b.label === undefined) ||
							(a.label ?? "").localeCompare(b.label ?? "")
					)
					.map((group) => ({
						...group,
						places: sortPlaces(group.places, sort),
					})),
				kind,
				total: ofKind.length,
			},
		];
	});
}
