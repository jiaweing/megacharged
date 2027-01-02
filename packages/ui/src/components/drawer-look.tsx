"use client";

/**
 * The look of a phone's drawer without what opens and closes it: the card,
 * its close button, where it floats and its grab bar. The drawer
 * (drawer.tsx) and the map's own sheets (apps/web components/screen/sheet.tsx)
 * wear it. It stands by itself so a sheet, which is on the first view, does
 * not bring the drawer's library into the page's first script.
 */

/** The card: its parts in a column. It clips, so nothing can scroll the card itself. */
export const DRAWER_SURFACE =
	"moco-island flex flex-col overflow-clip rounded-[1.75rem] text-card-foreground data-pulling:select-none";

/** The round close button in the card's title row. */
export const DRAWER_CLOSE_BUTTON =
	"flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";

/** Where the card floats: 8 px from the edges, clear of the home bar. */
export const DRAWER_FLOAT =
	"inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))]";

const GRIP =
	"group/grip flex h-6 w-full shrink-0 cursor-grab touch-none select-none items-center justify-center outline-none active:cursor-grabbing";

/** The grab bar on top of the card; with more than one height, a button for the next. */
export function DrawerGrip({
	label,
	onTap,
}: {
	label: string;
	onTap?: () => void;
}) {
	const bar = (
		<span
			aria-hidden="true"
			className="h-1.5 w-10 rounded-full bg-foreground/25 group-focus-visible/grip:bg-ring"
		/>
	);
	return onTap ? (
		<button
			aria-label={label}
			className={GRIP}
			data-drawer-grip=""
			onClick={onTap}
			type="button"
		>
			{bar}
		</button>
	) : (
		<div aria-hidden="true" className={GRIP} data-drawer-grip="">
			{bar}
		</div>
	);
}
