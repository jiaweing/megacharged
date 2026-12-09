import type { BrandColour } from "@/lib/brand-kit";

import { CopyButton } from "./copy-button";

/** One colour: a block of it, its name, what it is for and its hex to copy. */
export function ColourSwatch({ colour }: { colour: BrandColour }) {
	return (
		<li className="flex flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-[0_3px_0_var(--surface-lip)]">
			{/* The thin ring keeps white and near-white blocks apart from the card. */}
			<div
				aria-hidden="true"
				className="h-20 ring-1 ring-black/10 ring-inset dark:ring-white/10"
				style={{ backgroundColor: colour.hex }}
			/>
			<div className="flex flex-1 flex-col gap-1 p-3">
				<p className="font-black font-heading text-heading text-lg uppercase leading-none tracking-tight">
					{colour.name}
				</p>
				<p className="font-medium text-muted-foreground text-xs/snug">
					{colour.use}
				</p>
				<div className="mt-auto flex items-center justify-between gap-2 pt-2">
					<code className="font-bold font-label text-foreground text-sm tabular-nums">
						{colour.hex}
					</code>
					<CopyButton value={colour.hex} what={`the hex of ${colour.name}`} />
				</div>
			</div>
		</li>
	);
}
