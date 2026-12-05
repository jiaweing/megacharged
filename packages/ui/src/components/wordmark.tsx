import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

/**
 * The mocodb mark: a lowercase m that is a little monster, white on a violet
 * tile. One flat shape, like our other product marks, so it reads at favicon
 * size. It is our own drawing: nothing in it is taken, traced or adapted from
 * Supercell or mo.co art, and it must stay clearly different from their logos.
 * The same drawing is in apps/web/src/app/icon.svg and public/favicon.
 */
const MARK_GLYPH =
	"M9 45V27A11.5 11.5 0 0 1 32 27A11.5 11.5 0 0 1 55 27V45A4 4 0 0 1 51 49H47A4 4 0 0 1 43 45V40.5A2.5 2.5 0 0 0 38 40.5V45A4 4 0 0 1 34 49H30A4 4 0 0 1 26 45V40.5A2.5 2.5 0 0 0 21 40.5V45A4 4 0 0 1 17 49H13A4 4 0 0 1 9 45ZM20.19 26.36L25.82 28.41A3.6 5.4 0 1 1 20.19 26.36ZM43.81 26.36L38.18 28.41A3.6 5.4 0 1 0 43.81 26.36Z";

function Mark({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<svg
			aria-hidden="true"
			className={cn("size-8 shrink-0", className)}
			viewBox="0 0 64 64"
			{...props}
		>
			<rect fill="#883cb9" height="64" rx="18" width="64" />
			<path d={MARK_GLYPH} fill="#ffffff" fillRule="evenodd" />
		</svg>
	);
}

function Wordmark({
	className,
	onDark = false,
	...props
}: React.ComponentProps<"span"> & { onDark?: boolean }) {
	return (
		<span
			className={cn(
				// Our own type, never the game's font: the wordmark must not read as
				// a Supercell logo.
				"inline-flex items-center gap-2 font-black font-wordmark text-xl lowercase not-italic leading-none tracking-tight",
				onDark ? "text-white" : "text-heading",
				className
			)}
			{...props}
		>
			<Mark />
			<span>
				moco
				<span className={onDark ? "text-moco-cyan" : "text-heading-accent"}>
					db
				</span>
			</span>
		</span>
	);
}

export { MARK_GLYPH, Mark, Wordmark };
