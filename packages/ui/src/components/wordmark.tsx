import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

/**
 * The mocodb mark: three claw slashes, orange on a dark plum tile. The hunt
 * in one bold stroke set, so it reads at favicon size. It is our own drawing:
 * nothing in it is taken, traced or adapted from Supercell or mo.co art, and
 * it must stay clearly different from their logos. The same drawing is in
 * apps/web/src/app/icon.svg and public/favicon.
 */
const MARK_GLYPH =
	"M9 11Q30 29 21 56Q17.5 31 9 11ZM24 7Q45 25 36 52Q32.5 27 24 7ZM39 11Q60 29 51 56Q47.5 31 39 11Z";
const MARK_TILE = "#2a1338";
const MARK_INK = "#ff7b1c";

function Mark({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<svg
			aria-hidden="true"
			className={cn("size-8 shrink-0", className)}
			viewBox="0 0 64 64"
			{...props}
		>
			<rect fill={MARK_TILE} height="64" rx="18" width="64" />
			<path d={MARK_GLYPH} fill={MARK_INK} />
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

export { MARK_GLYPH, MARK_INK, MARK_TILE, Mark, Wordmark };
