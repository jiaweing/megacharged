import { buttonVariants } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";

import { PageBand } from "@/components/game/bits";
import { StandInPage } from "@/components/screen/stand-in-page";

export const metadata: Metadata = {
	title: "Not found",
};

/** Shown for an address that leads nowhere. */
export default function NotFound() {
	return (
		<StandInPage>
			<PageBand>
				<div className="flex max-w-2xl flex-col items-start gap-5">
					<Tag tone="orange">Error 404</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						Off the <span className="text-moco-cyan">map</span>
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						Nothing lives at this address. It may have been renamed in a game
						update, or the link was cut short.
					</p>
					<div className="flex flex-wrap gap-3">
						<Link
							className={buttonVariants({ size: "lg", variant: "cta" })}
							href="/"
						>
							Open the map
						</Link>
						<Link
							className={cn(
								buttonVariants({ size: "lg", variant: "secondary" }),
								"text-moco-plum [--slab-lip:#0086b8] [--slab:var(--moco-cyan)]"
							)}
							href="/db"
						>
							Search the database
						</Link>
					</div>
				</div>
			</PageBand>
		</StandInPage>
	);
}
