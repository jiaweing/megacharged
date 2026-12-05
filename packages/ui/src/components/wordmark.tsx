import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

/**
 * The mocodb mark: a map marker diamond on a violet tile. It is our own
 * drawing and is kept clearly different from any Supercell logo.
 */
function Mark({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<svg
			aria-hidden="true"
			className={cn("size-8 shrink-0", className)}
			viewBox="0 0 32 32"
			{...props}
		>
			<rect fill="#883cb9" height="32" rx="9" width="32" />
			<path d="M16 4.5 27.5 16 16 27.5 4.5 16Z" fill="#00bcfe" />
			<path d="M16 10 22 16 16 22 10 16Z" fill="#2d0443" />
			<circle cx="16" cy="16" fill="#ffffff" r="2.4" />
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

export { Mark, Wordmark };
