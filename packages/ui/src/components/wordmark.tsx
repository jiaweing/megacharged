import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

/**
 * The Megacharged mark: three smooth, tapered claw slashes on a tile, each one solid in
 * the other ink from the tile, in black and white only. The tile takes the ink of the ground it stands on (black on a light
 * ground, white on a dark one) and the claws take the other. The hunt in one
 * bold stroke set, so it reads at favicon size. It is our own drawing:
 * nothing in it is taken, traced or adapted from Supercell or mo.co art, and
 * it must stay clearly different from their logos. The same drawing is in
 * apps/web/src/app/icon.svg and public/favicon.
 */
const MARK_GLYPH =
	"M34.92 9.57C25.4 11.04 17.72 20.88 10.91 40.31C24.55 26.21 32.23 16.38 34.92 9.57ZM46.34 13.8C35.6 16.83 25.75 29.44 15.56 53.2C32.58 34.77 42.43 22.16 46.34 13.8ZM53.2 23.86C43.68 25.33 36 35.16 29.19 54.59C42.83 40.5 50.51 30.66 53.2 23.86Z";

function Mark({
	className,
	onDark = false,
	...props
}: React.ComponentProps<"svg"> & {
	/** The ground is dark in both themes (the top bar, the footer). */
	onDark?: boolean;
}) {
	return (
		<svg
			aria-hidden="true"
			className={cn("size-8 shrink-0", className)}
			viewBox="0 0 64 64"
			{...props}
		>
			<rect
				className={onDark ? "fill-white" : "fill-black dark:fill-white"}
				height="64"
				rx="18"
				width="64"
			/>
			<path
				className={onDark ? "fill-black" : "fill-white dark:fill-black"}
				d={MARK_GLYPH}
				fillRule="evenodd"
			/>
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
				"inline-flex items-center gap-2 font-black font-wordmark text-xl not-italic leading-none tracking-tight",
				onDark ? "text-white" : "text-black dark:text-white",
				className
			)}
			{...props}
		>
			<Mark onDark={onDark} />
			<span>
				Mega
				{/* The second half is the same ink, only lighter: no colour. */}
				<span className="opacity-60">charged</span>
			</span>
		</span>
	);
}

export { MARK_GLYPH, Mark, Wordmark };
