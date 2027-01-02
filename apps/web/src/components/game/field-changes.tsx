import type { FieldChange } from "@mocodb/game-data/field-diff";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { ArrowRightIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { MoreDetails } from "@/components/game/more-details";
import {
	FIRST_FIELDS,
	type LinkedRefs,
	type ShownChange,
	type ShownValue,
} from "@/lib/game/history";
import { type TidyChanges, tidyChanges } from "@/lib/game/history-tidy";

/** One side of a change: a link when it names a released record. */
function Value({ value, old }: { value: ShownValue; old: boolean }) {
	const className = old
		? "font-semibold text-muted-foreground line-through decoration-2"
		: "font-black font-heading text-heading tabular-nums";
	if (value.href) {
		return (
			<Link
				className={`${className} underline underline-offset-4 hover:text-heading-accent`}
				href={value.href as Route}
			>
				{value.text}
			</Link>
		);
	}
	return <span className={className}>{value.text}</span>;
}

function ChangeRow({ change }: { change: ShownChange }) {
	return (
		<li className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
			<span className="font-semibold text-muted-foreground text-sm">
				{change.label}
			</span>
			<span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 break-words sm:justify-end sm:text-right">
				{change.before && change.after ? (
					<>
						<Value old value={change.before} />
						<ArrowRightIcon
							aria-label="became"
							className="size-4 shrink-0 self-center stroke-[2.75] text-heading-accent"
							role="img"
						/>
					</>
				) : null}
				{change.after ? <Value old={false} value={change.after} /> : null}
				{change.before && !change.after ? (
					<>
						<Value old value={change.before} />
						<span className="font-semibold text-muted-foreground text-sm">
							gone
						</span>
					</>
				) : null}
			</span>
		</li>
	);
}

/**
 * What changed in one record in one version, already in a player's words:
 * label, before and after. Past the first few the rows fold away, and one
 * line sums up what they do not list.
 */
export function ShownChanges({
	changes: { note, rows: shown },
}: {
	changes: TidyChanges;
}) {
	const first = shown.slice(0, FIRST_FIELDS);
	const rest = shown.slice(FIRST_FIELDS);
	return (
		<div className="flex flex-col gap-2">
			<ul className="flex flex-col gap-2">
				{first.map((change) => (
					<ChangeRow change={change} key={change.path} />
				))}
			</ul>
			{rest.length > 0 ? (
				<MoreDetails
					fewer="Fewer changes"
					more={`${rest.length} more ${rest.length === 1 ? "change" : "changes"}`}
				>
					<ul className="mt-2 flex flex-col gap-2">
						{rest.map((change) => (
							<ChangeRow change={change} key={change.path} />
						))}
					</ul>
				</MoreDetails>
			) : null}
			{note ? (
				<p className="font-semibold text-muted-foreground text-sm">{note}</p>
			) : null}
		</div>
	);
}

/** The field changes of one record in one version as a player reads them (see `tidyChanges`). */
export function FieldChanges({
	fields,
	kind,
	linked,
	moreFields = 0,
}: {
	fields: readonly FieldChange[];
	kind: EntityKind;
	linked: LinkedRefs;
	moreFields?: number;
}) {
	return (
		<ShownChanges changes={tidyChanges(fields, kind, linked, moreFields)} />
	);
}
