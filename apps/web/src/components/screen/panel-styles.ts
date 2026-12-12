/**
 * Class lists and the number format the panels beside the map share: the
 * legend, the browse lists, the record and the game versions.
 */

export const number = new Intl.NumberFormat("en");

/** The title on top of a panel tab: "On this map", "Daily jobs", "Game database". */
export const PANEL_TITLE =
	"px-1 font-black font-heading text-heading text-sm uppercase tracking-wide";

/** A section title inside a panel. */
export const HEAD =
	"font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider";

/** A short note under a title. */
export const NOTE = "font-label font-medium text-muted-foreground text-xs/snug";

/** A note that stands on its own in a muted box. */
export const PLAIN_NOTE =
	"rounded-xl bg-muted p-3 font-label font-medium text-foreground text-sm/snug";

/** The round back button left of a panel title, the same shape as a record's close button. */
export const BACK =
	"flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";

/** A row that opens something, full width. */
export const ROW =
	"flex w-full items-center gap-2.5 rounded-xl bg-muted p-2 text-left text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none";

/** The "Latest" tag next to the newest game version. */
export const LATEST_TAG =
	"rounded-md bg-moco-teal px-1.5 py-0.5 font-bold font-label text-[#04260f] text-[0.7rem] uppercase leading-none tracking-wide";
