import type * as React from "react";

/**
 * The site's disclosure: a small slab button that opens the rest of a list
 * ("4 more places", then "Fewer places"). Works without JavaScript.
 */
export function MoreDetails({
	children,
	fewer,
	more,
}: {
	children: React.ReactNode;
	/** Button text while open. */
	fewer: string;
	/** Button text while closed. */
	more: string;
}) {
	return (
		<details className="motion-details group/more">
			<summary className="moco-slab inline-flex h-9 cursor-pointer list-none items-center px-4 font-black font-heading text-white text-xs uppercase tracking-wide [--slab-lip:var(--moco-night)] [--slab:var(--moco-tab-off)] hover:[--slab:var(--moco-row)] [&::-webkit-details-marker]:hidden">
				<span className="group-open/more:hidden">{more}</span>
				<span className="hidden group-open/more:inline">{fewer}</span>
			</summary>
			{children}
		</details>
	);
}
