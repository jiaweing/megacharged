import {
	MEASURE_INFO,
	TARGET_MEASURES,
	type Target,
	targetLabel,
	targetsOf,
	targetValue,
} from "@mocodb/game-data/targets";
import { cn } from "@mocodb/ui/lib/utils";

/**
 * The goals of one rift or dojo as small tiles, score goals then time goals,
 * goal 1 first. Each value is the stored number (points, or seconds shown as
 * minutes and seconds); its table and column show on hover.
 */
export function TargetGoals({
	className,
	targets,
}: {
	className?: string;
	targets: readonly Target[];
}) {
	const goals = TARGET_MEASURES.flatMap((measure) =>
		targetsOf(targets, measure)
	);
	if (goals.length === 0) {
		return null;
	}
	return (
		<dl className={cn("flex flex-wrap gap-1.5", className)}>
			{goals.map((target) => (
				<div
					className="flex flex-col-reverse gap-0.5 rounded-lg bg-muted px-2.5 py-1.5"
					key={`${target.measure}-${target.goal}-${target.weapon ?? ""}`}
					title={`From ${target.source}${
						target.measure === "time"
							? `, ${target.value} ${MEASURE_INFO.time.unit}`
							: ""
					}`}
				>
					<dt className="font-label font-medium text-[0.7rem] text-muted-foreground leading-none">
						{targetLabel(target)}
					</dt>
					<dd className="font-black font-heading text-base text-foreground tabular-nums leading-none">
						{targetValue(target)}
					</dd>
				</div>
			))}
		</dl>
	);
}
