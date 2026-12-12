"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { ClipboardListIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useDailyJobList } from "@/components/map/use-daily-jobs";
import {
	areaJobs,
	areasRewarding,
	jobsAsking,
	jobsDropping,
	rewardAmounts,
} from "@/lib/map/daily-jobs";
import { CREATURES } from "@/lib/map/entry-links";

import { type RecordActions, Section } from "./record-bits";

/**
 * Where a record meets the daily jobs: the jobs that ask for a material or
 * for what a monster, boss, event or friendly drops, the areas whose jobs
 * give an upgrade core, and an area's own jobs. Each row opens that area's map with its jobs in the
 * panel's Jobs tab, the one place to tick them off. Records with no part in
 * the jobs show nothing.
 */

/** One row: an area, what it says about the record, and a way to its jobs. */
function JobRow({
	children,
	name,
	onPress,
	tag,
}: {
	children?: ReactNode;
	name: string;
	onPress: () => void;
	tag?: string;
}) {
	return (
		<button
			className="flex w-full items-start gap-2.5 rounded-lg bg-muted px-2.5 py-2 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={onPress}
			type="button"
		>
			<ClipboardListIcon
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0 stroke-[2.5] text-heading-accent"
			/>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="truncate font-semibold text-sm">{name}</span>
				{children}
			</span>
			{tag ? (
				<span className="mt-0.5 shrink-0 font-bold font-label text-count text-xs tabular-nums">
					{tag}
				</span>
			) : null}
		</button>
	);
}

const JOB_KINDS: readonly EntityKind[] = [
	...CREATURES,
	"material",
	"upgradeCore",
	"area",
];

/** Only kinds that can be part of a job ask for the jobs. */
export function RecordJobs(props: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	return JOB_KINDS.includes(props.entity.kind) ? <JobLinks {...props} /> : null;
}

function JobLinks({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const answer = useDailyJobList();
	const list = answer.status === "ready" ? answer.value : undefined;
	if (!list) {
		return null;
	}
	const ref = { kind: entity.kind, slug: entity.slug };

	if (entity.kind === "area") {
		const own = areaJobs(list, entity.slug);
		return own ? (
			<Section title="Daily jobs">
				<JobRow
					name={`${own.jobs} jobs to pick from`}
					onPress={() => actions.onJobs(entity.slug)}
					tag={`${own.picks} a day`}
				/>
			</Section>
		) : null;
	}

	if (entity.kind === "upgradeCore") {
		const areas = areasRewarding(list, ref);
		return areas.length > 0 ? (
			<Section title="Daily job reward">
				<ul className="flex flex-col gap-1">
					{areas.map(({ amounts, area }) => (
						<li key={area.slug}>
							<JobRow
								name={area.name}
								onPress={() => actions.onJobs(area.slug)}
								tag={rewardAmounts({ amounts, xp: false })}
							/>
						</li>
					))}
				</ul>
			</Section>
		) : null;
	}

	const areas =
		entity.kind === "material"
			? jobsAsking(list, entity.key)
			: jobsDropping(list, ref);
	return areas.length > 0 ? (
		<Section title="Daily jobs">
			<ul className="flex flex-col gap-1">
				{areas.map(({ area, jobs }) => (
					<li key={area.slug}>
						<JobRow name={area.name} onPress={() => actions.onJobs(area.slug)}>
							{jobs.map((job) => (
								<span
									className="font-label font-medium text-muted-foreground text-xs"
									key={job}
								>
									{job}
								</span>
							))}
						</JobRow>
					</li>
				))}
			</ul>
		</Section>
	) : null;
}
