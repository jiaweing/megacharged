import {
	SPEEDRUN_CREDIT,
	SPEEDRUN_LINK_TEXT,
	speedrunCategory,
} from "@mocodb/game-data/speedrun";
import { cn } from "@mocodb/ui/lib/utils";
import { ArrowUpRightIcon } from "lucide-react";

/**
 * The link out to the community's runs of a kind of place on speedrun.com,
 * with the credit their CC BY-NC licence asks for. Only a link: mocodb never
 * fetches, copies or keeps their run data. Nothing shows for a kind that has
 * no checked category (packages/game-data/src/speedrun.ts).
 */
export function SpeedrunLink({
	className,
	kind,
}: {
	className?: string;
	kind: string;
}) {
	const category = speedrunCategory(kind);
	if (!category) {
		return null;
	}
	return (
		<p className={cn("flex flex-col items-start gap-1", className)}>
			<a
				className="inline-flex items-center gap-1 rounded-md font-bold font-label text-heading-accent text-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
				href={category.url}
				rel="noopener noreferrer"
				target="_blank"
			>
				{SPEEDRUN_LINK_TEXT}
				<span className="sr-only"> ({category.name}, opens in a new tab)</span>
				<ArrowUpRightIcon
					aria-hidden="true"
					className="size-4 shrink-0 stroke-[2.5]"
				/>
			</a>
			<span className="font-label font-medium text-muted-foreground text-xs">
				{SPEEDRUN_CREDIT}
			</span>
		</p>
	);
}
