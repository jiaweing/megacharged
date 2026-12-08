import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

/**
 * Jagged energy shards for the back of a band. Our own drawing, in the
 * colours of the chaos lightning in mo.co's key art: blue, aqua and a yellow
 * spark. Put it inside a `moco-band`, which keeps it behind the content.
 */
function Shards({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<svg
			aria-hidden="true"
			className={cn(
				"pointer-events-none absolute inset-0 -z-10 size-full",
				className
			)}
			preserveAspectRatio="xMidYMid slice"
			viewBox="0 0 1200 600"
			{...props}
		>
			<path
				d="M-40 420 300 250 270 340 520 230 250 520 285 420Z"
				fill="#1866b8"
			/>
			<path
				d="M700 -20 1240 -20 1240 330 980 470 1030 330 820 400 960 180 760 240Z"
				fill="#238ceb"
			/>
			<path
				d="M905 60 1010 120 975 30 1090 130 1065 40 1180 190 1060 150 1085 230 985 150 1005 220Z"
				fill="#04f7d3"
			/>
			<path
				d="M1010 330 1075 300 1058 345 1130 318 1050 420 1066 365Z"
				fill="#ffe100"
			/>
			{/* Deep blue, not aqua: page breadcrumbs in cyan sit on top of this one. */}
			<path d="M90 90 150 62 136 104 200 80 128 172 142 122Z" fill="#1866b8" />
			<path
				d="M560 500 620 478 606 512 668 494 600 572 612 530Z"
				fill="#1866b8"
			/>
		</svg>
	);
}

export { Shards };
