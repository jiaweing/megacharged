"use client";

import {
	type DailyJobList,
	type DailyJobPlace,
	type DailyJobRewardGroup,
	type DailyJobTarget,
	placeJobs,
} from "@mocodb/game-data/daily-jobs";
import { Skeleton } from "@mocodb/ui/components/skeleton";
import { cn } from "@mocodb/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useState, useSyncExternalStore } from "react";

import { assetUrl } from "@/lib/asset";
import { entityHref } from "@/lib/kind-style";
import { localStore } from "@/lib/local-store";
import {
	checkDay,
	checksOn,
	DAILY_CHECKS_NAME,
	DAILY_CHECKS_VERSION,
	dailyCheckId,
	NO_CHECKS,
	parseChecks,
	placeRewards,
	placesOnStage,
	readDailyJobs,
	rewardAmounts,
	rewardLabel,
	toggleCheck,
	untilReset,
} from "@/lib/map/daily-jobs";
import type { Stage } from "@/lib/map/model";
import { type ApiStore, useApiValue } from "@/lib/screen/use-api";

const PATH = "/api/daily-jobs";
const TICK_MS = 30_000;

const answers: ApiStore<DailyJobList> = new Map();

const checksStore = localStore({
	keep: (checks) => checks.done.length > 0,
	name: DAILY_CHECKS_NAME,
	parse: parseChecks,
	version: DAILY_CHECKS_VERSION,
});

/** The time now, ticking every half minute; undefined until the page runs in the browser. */
function useNow(): Date | undefined {
	const [now, setNow] = useState<Date | undefined>(undefined);
	useEffect(() => {
		setNow(new Date());
		const timer = setInterval(() => setNow(new Date()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

/** "20 Snoutter Brow from Snoutter, Big Snoutter": the sources link to their pages. */
function Target({ target }: { target: DailyJobTarget }) {
	const linked = target.sources.flatMap((source) =>
		source.ref && source.slug
			? [
					{
						href: entityHref(source.ref.kind, source.slug),
						key: source.character,
						name: source.name ?? source.character,
					},
				]
			: []
	);
	return (
		<li className="text-muted-foreground text-xs leading-snug">
			<span className="font-bold text-foreground">
				{target.amount} {target.name}
			</span>
			{linked.length > 0 ? " from " : null}
			{linked.map((source, i) => (
				<Fragment key={source.key}>
					{i > 0 ? ", " : null}
					<Link
						className="rounded-sm font-bold text-heading-accent outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
						href={source.href}
					>
						{source.name}
					</Link>
				</Fragment>
			))}
		</li>
	);
}

/**
 * One reward item: its game icon and the amounts it comes in ("×3/10",
 * "1K-10K" for XP). Upgrade cores open their page. The full name is in the
 * tooltip and for screen readers.
 */
function RewardChip({ reward }: { reward: DailyJobRewardGroup }) {
	const label = rewardLabel(reward);
	const icon = reward.iconUrl ? assetUrl(reward.iconUrl) : undefined;
	const body = (
		<>
			{icon ? (
				// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
				<img
					alt=""
					className="size-6 shrink-0 object-contain"
					decoding="async"
					height={24}
					loading="lazy"
					src={icon}
					width={24}
				/>
			) : (
				<span className="font-bold text-foreground">{reward.name}</span>
			)}
			<span className="font-bold font-label text-foreground tabular-nums">
				{rewardAmounts(reward)}
			</span>
			<span className="sr-only">{label}</span>
		</>
	);
	const chip =
		"flex items-center gap-1 rounded-lg bg-card py-0.5 pr-2 pl-1 text-xs outline-none";
	return (
		<li title={label}>
			{reward.record ? (
				<Link
					aria-label={label}
					className={cn(
						chip,
						"hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
					)}
					href={entityHref(reward.record.kind, reward.record.slug)}
				>
					{body}
				</Link>
			) : (
				<span className={cn(chip, !icon && "pl-2")}>{body}</span>
			)}
		</li>
	);
}

function Place({
	done,
	onToggle,
	place,
}: {
	done: string[];
	onToggle: (id: string) => void;
	place: DailyJobPlace;
}) {
	const jobs = placeJobs(place);
	const ticked = jobs.filter((job) =>
		done.includes(dailyCheckId(place.slug, job.id))
	).length;
	const picks = place.bags.reduce((sum, bag) => sum + bag.pick, 0);
	const rewards = placeRewards(place);
	return (
		<li className="flex flex-col gap-1.5">
			<h4 className="flex items-baseline justify-between gap-2 px-1 font-black font-heading text-sm uppercase leading-tight tracking-tight">
				<span className="min-w-0 break-words">{place.name}</span>
				<span className="shrink-0 font-bold font-label text-muted-foreground text-xs normal-case tracking-normal">
					{picks} a day from {jobs.length}
				</span>
			</h4>
			<ul className="flex flex-col gap-1">
				{jobs.map(({ id, job }) => {
					const checkId = dailyCheckId(place.slug, id);
					const on = done.includes(checkId);
					return (
						<li
							className="flex items-start gap-2.5 rounded-lg bg-card px-2 py-1.5"
							key={id}
						>
							<button
								aria-label={job.text}
								aria-pressed={on}
								className={cn(
									"mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
									on
										? "border-primary bg-primary text-primary-foreground"
										: "border-muted-foreground/50"
								)}
								onClick={() => onToggle(checkId)}
								type="button"
							>
								{on ? <CheckIcon className="size-3.5 stroke-4" /> : null}
							</button>
							<div className="min-w-0 flex-1">
								<p
									className={cn(
										"font-bold text-sm leading-snug",
										on && "text-muted-foreground line-through"
									)}
								>
									{job.text}
								</p>
								{job.targets.length > 0 ? (
									<ul className="mt-0.5 flex flex-col gap-0.5">
										{job.targets.map((target) => (
											<Target key={target.key} target={target} />
										))}
									</ul>
								) : null}
							</div>
						</li>
					);
				})}
			</ul>
			{rewards.length > 0 ? (
				<div className="flex flex-col gap-1 px-1">
					<h5 className="font-black font-heading text-[0.65rem] text-muted-foreground uppercase tracking-wider">
						Rewards
					</h5>
					<ul className="flex flex-wrap gap-1">
						{rewards.map((reward) => (
							<RewardChip key={reward.name} reward={reward} />
						))}
					</ul>
				</div>
			) : null}
			{ticked > 0 ? (
				<p className="px-1 font-bold text-muted-foreground text-xs">
					{Math.min(ticked, picks)} of {picks} done today
				</p>
			) : null}
		</li>
	);
}

/**
 * The daily jobs of the areas on this map, as a checklist: each area's pools,
 * the jobs it draws a day, what each asks for and who drops it. Ticks stay in
 * the browser until the jobs turn over. Nothing shows when the map has no jobs.
 */
export function DailyJobs({
	stage,
}: {
	stage: Pick<Stage, "param" | "places">;
}) {
	const answer = useApiValue(answers, PATH, readDailyJobs);
	const now = useNow();
	const checks = useSyncExternalStore(
		checksStore.subscribe,
		checksStore.read,
		() => NO_CHECKS
	);

	if (answer.status === "loading" || (answer.status === "ready" && !now)) {
		return <Skeleton aria-hidden="true" className="h-24" />;
	}
	if (answer.status !== "ready" || !(answer.value && now)) {
		return null;
	}
	const list = answer.value;
	const places = placesOnStage(list, stage);
	if (places.length === 0) {
		return null;
	}
	const day = checkDay(now, list);
	const done = checksOn(checks, day);

	return (
		<section aria-label="Daily jobs" className="rounded-xl bg-muted p-2">
			<h3 className="flex items-baseline justify-between gap-2 px-1 pb-2 font-black font-heading text-[0.65rem] text-muted-foreground uppercase tracking-wider">
				Daily jobs
				<span className="font-bold font-label normal-case tracking-normal">
					New jobs in {untilReset(now, list.resetUtcHour)}
				</span>
			</h3>
			<ul className="flex flex-col gap-3">
				{places.map((place) => (
					<Place
						done={done}
						key={place.slug}
						onToggle={(id) => checksStore.write(toggleCheck(checks, day, id))}
						place={place}
					/>
				))}
			</ul>
		</section>
	);
}
