"use client";

import {
	type DailyJobPlace,
	type DailyJobRewardGroup,
	type DailyJobTarget,
	placeJobs,
} from "@mocodb/game-data/daily-jobs";
import { cn } from "@mocodb/ui/lib/utils";
import {
	CheckIcon,
	EyeIcon,
	MapPinIcon,
	MinusIcon,
	RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import {
	LoadingShape,
	ShapeBox,
	useInShape,
} from "@/components/loading-shape";
import { PANEL_TITLE } from "@/components/screen/panel-styles";
import { assetUrl } from "@/lib/asset";
import { entityHref } from "@/lib/kind-style";
import {
	type DayChecks,
	dailyCheckId,
	type JobMark,
	jobGroups,
	jobMarkers,
	markOf,
	NO_CHECKS,
	placeRewards,
	rewardAmounts,
	rewardLabel,
	untilReset,
} from "@/lib/map/daily-jobs";
import type { Stage } from "@/lib/map/model";

import type { DailyJobsState } from "./use-daily-jobs";

/** One source of a job's item: its page when it has one. */
interface SourceName {
	href?: ReturnType<typeof entityHref>;
	key: string;
	name: string;
}

const LINK_CLASS =
	"rounded-sm font-bold text-heading-accent outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60";

/**
 * "20 Snoutter Brow from Snoutter, Big Snoutter": the sources with a page
 * link to it, the others (the friendly Plump Spirits) are their name. An
 * item the job's text says is for a friendly links it: "5 Berry for
 * Geckorin".
 */
function Target({ target }: { target: DailyJobTarget }) {
	const { recipient } = target;
	const inShape = useInShape();
	const linked = target.sources.flatMap((source): SourceName[] => {
		if (source.ref && source.slug) {
			return [
				{
					href: entityHref(source.ref.kind, source.slug),
					key: source.character,
					name: source.name ?? source.character,
				},
			];
		}
		return !source.ref && source.name
			? [{ key: source.character, name: source.name }]
			: [];
	});
	return (
		<li className="flex items-start gap-1.5 text-muted-foreground text-xs leading-snug">
			{inShape ? <ShapeBox className="size-5" /> : null}
			{target.iconUrl ? (
				// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
				<img
					alt=""
					className="size-5 shrink-0 object-contain"
					decoding="async"
					height={20}
					loading="lazy"
					src={assetUrl(target.iconUrl)}
					width={20}
				/>
			) : null}
			<span className="min-w-0 pt-0.5">
				<span className="font-bold text-foreground">
					{target.amount} {target.name}
				</span>
				{linked.length > 0 ? " from " : null}
				{linked.map((source, i) => (
					<Fragment key={source.key}>
						{i > 0 ? ", " : null}
						{source.href ? (
							<Link className={LINK_CLASS} href={source.href}>
								{source.name}
							</Link>
						) : (
							<span className="font-bold text-foreground">{source.name}</span>
						)}
					</Fragment>
				))}
				{recipient?.ref && recipient.slug ? (
					<>
						{" for "}
						<Link
							className={LINK_CLASS}
							href={entityHref(recipient.ref.kind, recipient.slug)}
						>
							{recipient.name ?? recipient.character}
						</Link>
					</>
				) : null}
			</span>
		</li>
	);
}

/**
 * The picture of the job's first monster with one, else of the friendly
 * its item is for, for the card's corner.
 */
function JobPicture({ targets }: { targets: DailyJobTarget[] }) {
	const inShape = useInShape();
	if (inShape) {
		return <ShapeBox className="size-12 rounded-md" />;
	}
	const source = [
		...targets.flatMap((target) => target.sources),
		...targets.flatMap((target) =>
			target.recipient ? [target.recipient] : []
		),
	].find((item) => item.imageUrl);
	if (!source?.imageUrl) {
		return null;
	}
	return (
		// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
		<img
			alt={source.name ?? source.character}
			className="size-12 shrink-0 rounded-md bg-muted object-contain"
			decoding="async"
			height={48}
			loading="lazy"
			src={assetUrl(source.imageUrl)}
			title={source.name ?? source.character}
			width={48}
		/>
	);
}

/** The game icon of a reward item; its name when it has none. */
function RewardIcon({ icon, name }: { icon?: string; name: string }) {
	const inShape = useInShape();
	if (inShape) {
		return <ShapeBox className="size-6" />;
	}
	return icon ? (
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
		<span className="font-bold text-foreground">{name}</span>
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
			<RewardIcon icon={icon} name={reward.name} />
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

const MARK_LABEL: Record<JobMark, string> = {
	done: "Done. Click to clear",
	none: "Click to show only its monsters on the map",
	shown: "On the map. Click to mark done",
};

/** The job's mark: an empty box, a tick (on the map) or a dash (done). */
function MarkButton({
	mark,
	onClick,
	text,
}: {
	mark: JobMark;
	onClick: () => void;
	text: string;
}) {
	return (
		<button
			aria-label={`${text}: ${MARK_LABEL[mark]}`}
			className={cn(
				"mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
				mark === "shown" && "border-primary bg-primary text-primary-foreground",
				mark === "done" &&
					"border-muted-foreground/60 bg-muted-foreground/60 text-background",
				mark === "none" && "border-muted-foreground/50 hover:border-primary"
			)}
			onClick={onClick}
			title={MARK_LABEL[mark]}
			type="button"
		>
			{mark === "shown" ? <CheckIcon className="size-4 stroke-4" /> : null}
			{mark === "done" ? <MinusIcon className="size-4 stroke-4" /> : null}
		</button>
	);
}

function Place({
	marks,
	onCycle,
	onOpenPlace,
	place,
	stage,
}: {
	marks: DayChecks;
	onCycle: (id: string) => void;
	onOpenPlace: (place: DailyJobPlace) => void;
	place: DailyJobPlace;
	stage: Pick<Stage, "markers" | "param" | "places">;
}) {
	const jobs = placeJobs(place);
	const done = jobs.filter((job) =>
		marks.done.includes(dailyCheckId(place.slug, job.id))
	).length;
	const picks = place.bags.reduce((sum, bag) => sum + bag.pick, 0);
	const rewards = placeRewards(place);
	return (
		<li
			className="flex scroll-mt-3 flex-col gap-1.5"
			data-jobs-place={place.slug}
		>
			<h4 className="flex flex-col gap-0.5 px-1 font-black font-heading text-sm uppercase leading-tight tracking-tight">
				<button
					className="min-w-0 self-start break-words rounded-md text-left uppercase outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => onOpenPlace(place)}
					title={`About ${place.name}`}
					type="button"
				>
					{place.name}
				</button>
				<span className="font-bold font-label text-muted-foreground text-xs normal-case tracking-normal">
					The game picks {picks} of these {jobs.length} each day
				</span>
			</h4>
			<ul className="flex flex-col gap-1">
				{jobs.map(({ id, job }) => {
					const checkId = dailyCheckId(place.slug, id);
					const mark = markOf(marks, checkId);
					const pins =
						mark === "shown"
							? jobMarkers(stage, [
									{ groups: jobGroups(job), place: place.slug },
								]).length
							: 0;
					return (
						<li
							className={cn(
								"flex items-start gap-2.5 rounded-lg bg-card px-2 py-1.5",
								mark === "shown" && "ring-2 ring-primary"
							)}
							key={id}
						>
							<MarkButton
								mark={mark}
								onClick={() => onCycle(checkId)}
								text={job.text}
							/>
							<div className="min-w-0 flex-1">
								<p
									className={cn(
										"font-bold text-sm leading-snug",
										mark === "done" && "text-muted-foreground line-through"
									)}
								>
									{job.text}
								</p>
								{job.targets.length > 0 && mark !== "done" ? (
									<ul className="mt-0.5 flex flex-col gap-0.5">
										{job.targets.map((target) => (
											<Target key={target.key} target={target} />
										))}
									</ul>
								) : null}
								{mark === "shown" ? (
									<p className="mt-1 flex items-center gap-1 font-bold font-label text-heading-accent text-xs">
										<MapPinIcon aria-hidden="true" className="size-3.5" />
										{pins > 0
											? `${pins} ${pins === 1 ? "spot" : "spots"} on the map`
											: "No spawn spot on this map"}
									</p>
								) : null}
							</div>
							{mark === "done" ? null : <JobPicture targets={job.targets} />}
						</li>
					);
				})}
			</ul>
			{rewards.length > 0 ? (
				<div className="flex flex-col gap-1 px-1">
					<h5 className="font-black font-heading text-[0.65rem] text-muted-foreground uppercase tracking-wider">
						Rewards, one per finished job
					</h5>
					<ul className="flex flex-wrap gap-1">
						{rewards.map((reward) => (
							<RewardChip key={reward.name} reward={reward} />
						))}
					</ul>
				</div>
			) : null}
			{done > 0 ? (
				<p className="px-1 font-bold text-muted-foreground text-xs">
					{Math.min(done, picks)} of {picks} done today
				</p>
			) : null}
		</li>
	);
}

const ACTION =
	"flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-black font-heading text-xs uppercase tracking-wide outline-none transition-[translate] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-px motion-reduce:transition-none";

/** The areas that have daily jobs, to open one when this map has none. */
function OtherAreas({
	onGo,
	places,
}: {
	onGo: (area: string) => void;
	places: DailyJobPlace[];
}) {
	return (
		<section aria-label="Areas with daily jobs" className="flex flex-col gap-2">
			<p className="rounded-xl bg-muted p-3 font-semibold text-muted-foreground text-sm leading-snug">
				This map has no daily jobs. Open an area that has them:
			</p>
			<ul className="flex flex-col gap-1">
				{places.map((place) => (
					<li key={place.slug}>
						<button
							className="flex w-full items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 text-left font-bold text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={() => onGo(place.slug)}
							type="button"
						>
							<span className="min-w-0 truncate">{place.name}</span>
							<span className="shrink-0 font-label font-semibold text-muted-foreground text-xs">
								{placeJobs(place).length} jobs
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

/** The title of the jobs and how to use them; `until` once the clock is known. */
function JobsHead({ until }: { until?: string }) {
	return (
		<div className="flex flex-col gap-1 px-1">
			<h2
				className={cn(
					PANEL_TITLE,
					"flex items-baseline justify-between gap-2 px-0"
				)}
			>
				Daily jobs
				{until ? (
					<span className="font-bold font-label text-muted-foreground text-xs normal-case tracking-normal">
						New jobs in {until}
					</span>
				) : null}
			</h2>
			<p className="font-semibold text-muted-foreground text-xs leading-snug">
				Click a job to show only its monsters on the map. Click again to mark it
				done, and once more to clear it.
			</p>
		</div>
	);
}

/** An area with the usual two pools of four jobs, to set the room the jobs take while they load. */
const FILLER_PLACE: DailyJobPlace = {
	bags: ["a", "b"].map((id) => ({
		id,
		jobs: ["a", "b", "c", "d"].map((job) => ({
			key: `${id}-${job}`,
			targets: [
				{
					amount: 10,
					key: job,
					name: "stand in",
					sources: [{ character: job, name: "Some monster" }],
				},
			],
			text: "Collect 10 stand in",
		})),
		pick: 1,
		rewardItems: ["a", "b", "c", "d"].map((name) => ({
			amount: 100,
			name: `${id}-${name}`,
			text: name,
			xp: false,
		})),
		rewards: [],
	})),
	key: "loading",
	name: "Some area",
	slug: "loading",
};

const noop = () => undefined;

/**
 * The panel's Jobs tab: the daily jobs of the areas on this map as a
 * checklist. A click on a job shows only its monsters on the map, the next
 * marks it done, the next clears it. Marks stay in the browser until the jobs
 * turn over.
 */
export function DailyJobs({
	jobs,
	onGo,
	onOpenPlace,
	stage,
}: {
	jobs: DailyJobsState;
	/** Opens another area's map. */
	onGo: (area: string) => void;
	/** Opens an area's record beside the map. */
	onOpenPlace: (place: DailyJobPlace) => void;
	stage: Pick<Stage, "markers" | "param" | "places">;
}) {
	const { answer, marks, now, places } = jobs;
	if (answer.status === "loading" || (answer.status === "ready" && !now)) {
		return (
			<section aria-label="Daily jobs" className="flex flex-col gap-3">
				<JobsHead />
				<LoadingShape label="Loading the daily jobs.">
					<ul className="flex flex-col gap-4">
						<Place
							marks={NO_CHECKS}
							onCycle={noop}
							onOpenPlace={noop}
							place={FILLER_PLACE}
							stage={stage}
						/>
					</ul>
				</LoadingShape>
			</section>
		);
	}
	if (answer.status !== "ready" || !(answer.value && now)) {
		return (
			<p className="rounded-xl bg-muted p-3 font-semibold text-muted-foreground text-sm">
				The daily jobs did not load. Reload the page to try again.
			</p>
		);
	}
	const list = answer.value;
	if (places.length === 0) {
		return (
			<OtherAreas
				onGo={onGo}
				places={list.places.filter((place) => place.bags.length > 0)}
			/>
		);
	}
	const ids = places.flatMap((place) =>
		placeJobs(place).map(({ id }) => dailyCheckId(place.slug, id))
	);
	const anyShown = ids.some((id) => marks.shown.includes(id));
	const anyMark = anyShown || ids.some((id) => marks.done.includes(id));

	return (
		<section aria-label="Daily jobs" className="flex flex-col gap-3">
			<JobsHead until={untilReset(now, list.resetUtcHour)} />
			{anyMark ? (
				<div className="flex items-center gap-2">
					{anyShown ? (
						<button
							className={cn(
								ACTION,
								"bg-moco-row text-white shadow-[0_3px_0_var(--moco-panel)] hover:brightness-110"
							)}
							onClick={jobs.clearMap}
							title="Show every pin on the map again; done marks stay"
							type="button"
						>
							<EyeIcon aria-hidden="true" className="size-4 stroke-3" />
							All pins
						</button>
					) : null}
					<button
						className={cn(
							ACTION,
							"bg-moco-tab-off text-white shadow-[0_3px_0_rgb(0_0_0/35%)] hover:brightness-125"
						)}
						onClick={jobs.reset}
						title="Clear every mark on this map's jobs"
						type="button"
					>
						<RotateCcwIcon aria-hidden="true" className="size-4 stroke-3" />
						Reset jobs
					</button>
				</div>
			) : null}
			<ul className="flex flex-col gap-4">
				{places.map((place) => (
					<Place
						key={place.slug}
						marks={marks}
						onCycle={jobs.cycle}
						onOpenPlace={onOpenPlace}
						place={place}
						stage={stage}
					/>
				))}
			</ul>
		</section>
	);
}
