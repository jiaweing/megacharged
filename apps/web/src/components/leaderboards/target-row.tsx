import { clockTime, type TargetPlace } from "@mocodb/game-data/targets";
import Link from "next/link";

import { TargetGoals } from "@/components/game/target-goals";
import { entityHref, KIND_STYLE } from "@/lib/kind-style";

/**
 * One rift or dojo on the board: its name (to its page, where the map opens
 * on it), its run's time limit and its goals.
 */
export function TargetRow({ place }: { place: TargetPlace }) {
	const Icon = KIND_STYLE[place.kind].icon;
	return (
		<li className="flex flex-col gap-2 rounded-xl bg-card p-3 text-card-foreground md:flex-row md:items-center md:gap-4">
			<div className="flex min-w-0 items-start gap-2.5 md:w-72 md:shrink-0">
				<Icon
					aria-hidden="true"
					className="mt-0.5 size-4 shrink-0 stroke-[2.5] text-heading-accent"
				/>
				<div className="min-w-0">
					<Link
						className="font-bold text-foreground text-sm/snug underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
						href={entityHref(place.kind, place.slug)}
					>
						{place.name}
					</Link>
					{place.variant || place.timeLimit !== undefined ? (
						<p className="mt-0.5 font-label font-medium text-muted-foreground text-xs">
							{[
								place.variant,
								place.timeLimit === undefined
									? undefined
									: `Time limit ${clockTime(place.timeLimit)}`,
							]
								.filter(Boolean)
								.join(", ")}
						</p>
					) : null}
				</div>
			</div>
			<TargetGoals className="md:flex-1" targets={place.targets} />
		</li>
	);
}
