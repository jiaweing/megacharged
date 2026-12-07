import type { EntityData, Stat } from "../entity";
import type { EntityKind } from "../kinds";
import { keptRule, showsValue } from "./registry";
import type { StatPlace } from "./rule";

export interface PlacedStat {
	place: StatPlace;
	stat: Stat;
}

const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? value : []);

/**
 * Every stat a record carries: its own, its creature variants', its gear
 * levels' and its map markers'. Pages show stats from all four places.
 */
export function everyStat(
	data: EntityData,
	stats: readonly Stat[]
): PlacedStat[] {
	const shape = data as {
		levels?: unknown;
		map?: { markers?: unknown };
		variants?: unknown;
	};
	return [
		...stats.map((stat) => ({ place: "record" as const, stat })),
		...listOf<{ stats?: Stat[] }>(shape.variants).flatMap((variant) =>
			(variant.stats ?? []).map((stat) => ({ place: "variant" as const, stat }))
		),
		...listOf<Stat[]>(shape.levels).flatMap((level) =>
			level.map((stat) => ({ place: "level" as const, stat }))
		),
		...listOf<{ stats?: Stat[] }>(shape.map?.markers).flatMap((marker) =>
			(marker.stats ?? []).map((stat) => ({ place: "marker" as const, stat }))
		),
	];
}

/**
 * Stats a record carries that the registry does not keep for its type at
 * that place, or whose value the registry hides. An imported record has none.
 */
export const unkeptStats = (
	kind: EntityKind,
	data: EntityData,
	stats: readonly Stat[]
): PlacedStat[] =>
	everyStat(data, stats).filter(({ place, stat }) => {
		const rule = keptRule(kind, stat.source, place);
		return !(
			rule &&
			!rule.fromData &&
			showsValue(rule, stat.value) &&
			rule.label === stat.label
		);
	});
