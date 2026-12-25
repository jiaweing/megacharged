import { cn } from "@mocodb/ui/lib/utils";

/** A choice above a list, a sort or a filter option: a pill, cyan when it is on. */
export const choice = (on: boolean): string =>
	cn(
		"h-8 shrink-0 rounded-full px-3.5 font-bold font-label text-xs outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none",
		on
			? "bg-moco-cyan text-[#06222e]"
			: "bg-secondary text-muted-foreground hover:text-foreground"
	);

/** A plain text button: "Clear all", "Show all 31". */
export const TEXT_BUTTON =
	"h-8 shrink-0 rounded-md px-1 font-bold font-label text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60";
