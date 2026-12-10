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
	"M11.92 15C5.14 28.14 13.38 42.39 26.75 52.89C20.28 39.69 16.65 23.64 11.92 15ZM25.16 11.11C18.19 25.24 27.13 40.73 41.27 52.29C34.63 37.8 30.69 20.35 25.16 11.11ZM39.68 15C32.9 28.14 41.13 42.39 54.5 52.89C48.03 39.69 44.4 23.64 39.68 15Z";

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
