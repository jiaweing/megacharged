"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { lazy, Suspense, useState } from "react";

import { LoadingShape } from "@/components/loading-shape";
import {
	type Facet,
	type ListState,
	togglePick,
} from "@/lib/list/list-view";

import { choice, TEXT_BUTTON } from "./list-styles";

/** The phone's drawer comes with the first press on Filters, not with the page. */
const FilterDrawer = lazy(() => import("./filter-drawer"));

const number = new Intl.NumberFormat("en");

/** Options a group shows before "Show all"; one more than this is shown anyway. */
const GROUP_MAX = 12;

export interface FilterProps {
	/** Undefined while the list is still on its way. */
	facets: readonly Facet[] | undefined;
	onChange: (next: ListState) => void;
	state: ListState;
}

function FilterGroup({
	facet,
	onPick,
}: {
	facet: Facet;
	onPick: (value: string) => void;
}) {
	const [all, setAll] = useState(false);
	const { label, options } = facet;
	const long = options.length > GROUP_MAX + 1;
	const shown =
		long && !all
			? options.filter((option, index) => index < GROUP_MAX || option.picked)
			: options;
	return (
		<fieldset className="flex min-w-0 flex-col gap-2 border-0">
			<legend className="mb-2 font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider">
				{label}
			</legend>
			<div className="flex flex-wrap gap-1.5">
				{shown.map(({ count, name, picked, value }) => (
					<button
						aria-pressed={picked}
						className={cn(
							choice(picked),
							"flex max-w-full items-center gap-1.5",
							!picked && "text-foreground hover:bg-accent"
						)}
						key={value}
						onClick={() => onPick(value)}
						type="button"
					>
						<span className="truncate">{name}</span>
						<span
							className={cn(
								"font-medium tabular-nums",
								!picked && "text-muted-foreground"
							)}
						>
							{number.format(count)}
						</span>
					</button>
				))}
				{long ? (
					<button
						aria-expanded={all}
						className={TEXT_BUTTON}
						onClick={() => setAll(!all)}
						type="button"
					>
						{all ? "Show fewer" : `Show all ${options.length}`}
					</button>
				) : null}
			</div>
		</fieldset>
	);
}

/** Two groups of options, to set the room the filters take while they load. */
const FILLER_FACETS: Facet[] = [5, 3].map((size, group) => ({
	id: `${group}`,
	label: "A group",
	options: Array.from({ length: size }, (_, index) => ({
		count: 10,
		name: index % 2 === 0 ? "Option" : "Another one",
		picked: false,
		value: `${index}`,
	})),
}));

const noop = () => undefined;

/** Every filter of a list with its options, each with how many it shows. */
export function FilterGroups({ facets, onChange, state }: FilterProps) {
	if (!facets) {
		return (
			<LoadingShape
				className="flex flex-col gap-4"
				label="Loading the filters."
			>
				{FILLER_FACETS.map((facet) => (
					<FilterGroup facet={facet} key={facet.id} onPick={noop} />
				))}
			</LoadingShape>
		);
	}
	if (facets.length === 0) {
		return (
			<p className="font-label font-medium text-muted-foreground text-sm">
				Nothing left to filter by.
			</p>
		);
	}
	return (
		<div className="flex flex-col gap-4">
			{facets.map((facet) => (
				<FilterGroup
					facet={facet}
					key={facet.id}
					onPick={(value) => onChange(togglePick(state, facet.id, value))}
				/>
			))}
		</div>
	);
}

/**
 * The filters under a list's controls: they unfold in place, or on a phone
 * open in the bottom drawer.
 */
export function ListFilters({
	drawer = false,
	facets,
	id,
	matches,
	noun,
	onChange,
	onOpenChange,
	open,
	state,
}: FilterProps & {
	/** Open in the phone's bottom drawer. */
	drawer?: boolean;
	id: string;
	/** How many the list shows; undefined while that is not known. */
	matches: number | undefined;
	noun: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [used, setUsed] = useState(false);
	if (open && !used) {
		setUsed(true);
	}
	if (drawer) {
		// Stays once it was open, so it can slide away.
		return used ? (
			<Suspense fallback={null}>
				<FilterDrawer
					facets={facets}
					id={id}
					matches={matches}
					noun={noun}
					onChange={onChange}
					onOpenChange={onOpenChange}
					open={open}
					state={state}
				/>
			</Suspense>
		) : null;
	}
	return open ? (
		<section
			aria-label="Filters"
			className="rounded-xl border border-border p-3"
			id={id}
		>
			<FilterGroups facets={facets} onChange={onChange} state={state} />
		</section>
	) : null;
}
