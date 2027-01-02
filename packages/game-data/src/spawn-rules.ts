import type { MapMarker } from "./entity";
import type { StatValue } from "./stats/rule";
import { notSentinel } from "./stats/shows";

/**
 * How a creature spawns on one map, as far as the game's files say it:
 * - the seconds between spawns of a spot (zones.csv NPCSpawnFrequencySec). All
 *   nines mark a spot that does not come back on a timer, such as a boss of a
 *   story step; those are left out, so they do not count as spots to farm.
 * - whether the spot is an ambush (zones.csv IsAmbush): the creature waits
 *   out of sight and comes when a hunter is near.
 *
 * Which spot is next, how many are alive at once and what keeps a spot empty
 * is not in the files, so nothing here says it (#36).
 */

const TIMER_SOURCE = "zones.NPCSpawnFrequencySec";
const AMBUSH_SOURCE = "zones.IsAmbush";
/** On the bosses of a Chaos Fog: they come with its fight, not on a timer of their own. */
const FOG_SOURCE = "map script.encounters.code";

/** The spots of one creature on one map that come back on a timer. */
export interface SpawnRules {
	/** How many of the spots are ambushes. */
	ambush: number;
	/** The longest time between spawns among the spots, in seconds. */
	maxSeconds: number;
	/** The shortest one; the same as `maxSeconds` when all spots agree. */
	minSeconds: number;
	spots: number;
}

const statOf = (marker: MapMarker, source: string): StatValue | undefined =>
	marker.stats.find((stat) => stat.source === source)?.value;

/** The rules of these markers of one creature; undefined when no spot comes back. */
export function spawnRules(
	markers: readonly MapMarker[]
): SpawnRules | undefined {
	const rules: SpawnRules = {
		ambush: 0,
		maxSeconds: 0,
		minSeconds: Number.POSITIVE_INFINITY,
		spots: 0,
	};
	for (const marker of markers) {
		const seconds = statOf(marker, TIMER_SOURCE);
		if (
			marker.unplaced ||
			statOf(marker, FOG_SOURCE) !== undefined ||
			typeof seconds !== "number" ||
			seconds <= 0 ||
			!notSentinel(seconds)
		) {
			continue;
		}
		rules.spots += 1;
		rules.minSeconds = Math.min(rules.minSeconds, seconds);
		rules.maxSeconds = Math.max(rules.maxSeconds, seconds);
		if (statOf(marker, AMBUSH_SOURCE)) {
			rules.ambush += 1;
		}
	}
	return rules.spots > 0 ? rules : undefined;
}

/** "Every 30 s", or "Every 2 to 5 s" when the spots differ. */
export const spawnEvery = ({ maxSeconds, minSeconds }: SpawnRules): string =>
	minSeconds === maxSeconds
		? `Every ${maxSeconds} s`
		: `Every ${minSeconds} to ${maxSeconds} s`;
