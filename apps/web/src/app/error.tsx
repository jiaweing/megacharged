"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import Link from "next/link";
import { useEffect } from "react";

import { PageBand } from "@/components/game/bits";
import { StandInPage } from "@/components/screen/stand-in-page";

/** Shown in place of a page that broke while it was drawn, inside the site's
 * own header and footer. "Try again" draws the page once more. */
export default function PageError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error(error);
	}, [error]);

	return (
		<StandInPage>
			<PageBand>
				<div className="flex max-w-2xl flex-col items-start gap-5">
					<Tag tone="orange">Something broke</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						This page <span className="text-moco-cyan">tripped</span>
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						Something went wrong while this page was loading. Try again, or head
						back to the map. If it keeps happening, the game data for this entry
						may be odd after an update.
					</p>
					<div className="flex flex-wrap gap-3">
						<button
							className={buttonVariants({ size: "lg", variant: "cta" })}
							onClick={reset}
							type="button"
						>
							Try again
						</button>
						<Link
							className={cn(
								buttonVariants({ size: "lg", variant: "secondary" }),
								"text-moco-plum [--slab-lip:#0086b8] [--slab:var(--moco-cyan)]"
							)}
							href="/"
						>
							Open the map
						</Link>
					</div>
					{error.digest ? (
						<p className="font-medium text-sm text-white/60">
							Error code {error.digest}
						</p>
					) : null}
				</div>
			</PageBand>
		</StandInPage>
	);
}
