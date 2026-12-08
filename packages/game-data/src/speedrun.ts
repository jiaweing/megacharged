import type { TargetKind } from "./targets";

/**
 * Where the community's runs of a kind of place are: the categories of
 * mo.co on speedrun.com. Their run data is CC BY-NC, so mocodb never copies,
 * stores or caches it; a page only links out to the category, in a new tab,
 * with the credit below. Nothing here is fetched when a page loads or by the
 * server: the table is written and checked by hand, and
 * `bun run check-links` (packages/game-data/scripts/check-links.ts) asks
 * speedrun.com on demand that every link still names its category.
 */

export interface SpeedrunCategory {
	/** The category's id on speedrun.com, which check-links looks up. */
	id: string;
	/** The category's name on speedrun.com. */
	name: string;
	/** The category's page, as speedrun.com gives it (its `weblink`). */
	url: string;
}

/** Credit line next to every link out. */
export const SPEEDRUN_CREDIT = "Run data: speedrun.com, CC BY-NC";

/** Text of every link out. */
export const SPEEDRUN_LINK_TEXT = "Community runs on speedrun.com";

/** The game on speedrun.com (abbreviation "moco"). */
export const SPEEDRUN_GAME = {
	abbreviation: "moco",
	id: "76r49wl1",
	url: "https://www.speedrun.com/moco",
} as const;

/**
 * Our kind to its speedrun.com category. Checked by hand on 9 Dec 2026
 * against speedrun.com's API (game 76r49wl1, categories Rifts and Dojos);
 * the game's third category, Hunter Program, has no kind of place here.
 * A kind missing from this table gets no link.
 */
export const SPEEDRUN_CATEGORIES: Partial<Record<TargetKind, SpeedrunCategory>> =
	{
		dojo: {
			id: "xk9zzl62",
			name: "Dojos",
			url: "https://www.speedrun.com/moco?h=dojos&x=xk9zzl62",
		},
		rift: {
			id: "n2yyll72",
			name: "Rifts",
			url: "https://www.speedrun.com/moco?h=rifts&x=n2yyll72",
		},
	};

/** The speedrun.com category of a kind of place, when there is one. */
export const speedrunCategory = (kind: string): SpeedrunCategory | undefined =>
	SPEEDRUN_CATEGORIES[kind as TargetKind];
