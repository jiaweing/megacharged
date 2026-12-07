import type { FieldChange } from "@mocodb/game-data/field-diff";
import { ArrowRightIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { MoreDetails } from "@/components/game/more-details";
import {
	FIRST_FIELDS,
	type LinkedRefs,
	moreChanges,
	type ShownChange,
	type ShownValue,
	showChange,
} from "@/lib/game/history";

/** One side of a change: a link when it names a released record. */
function Value({ value, old }: { value?: ShownValue; old: boolean }) {
	const className = old
		? "font-semibold text-muted-foreground line-through decoration-2"
		: "font-black font-heading text-heading tabular-nums";
	if (!value) {
		return <span className="font-semibold text-muted-foreground">none</span>;
	}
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
				<Value old value={change.before} />
				<ArrowRightIcon
					aria-label="became"
					className="size-4 shrink-0 self-center stroke-[2.75] text-heading-accent"
					role="img"
				/>
				<Value old={false} value={change.after} />
			</span>
		</li>
	);
}

/**
 * The field changes of one record in one version: label, before and after in
 * the words of the record page. Past the first few they fold away, and the
 * changes the API left out are counted at the end.
 */
export function FieldChanges({
	fields,
	linked,
	moreFields = 0,
}: {
	fields: readonly FieldChange[];
	linked: LinkedRefs;
	moreFields?: number;
}) {
	const shown = fields.map((field) => showChange(field, linked));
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
			{moreFields > 0 ? (
				<p className="font-semibold text-muted-foreground text-sm">
					{moreChanges(moreFields)}
				</p>
			) : null}
		</div>
	);
}
