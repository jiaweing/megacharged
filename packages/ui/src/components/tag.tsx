import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

type Tone = "violet" | "orange" | "mint" | "navy" | "amber" | "blue";

/** Label bar with a spike on its corner, like the section labels in the game. */
function Tag({
	className,
	tone = "violet",
	...props
}: React.ComponentProps<"span"> & { tone?: Tone }) {
	return (
		<span
			className={cn("moco-tag", className)}
			data-slot="tag"
			data-tone={tone}
			{...props}
		/>
	);
}

/** Small numbered chip with a pointer, for steps and counts. */
function Chip({ className, ...props }: React.ComponentProps<"span">) {
	return (
		<span className={cn("moco-chip", className)} data-slot="chip" {...props} />
	);
}

export { Chip, Tag };
