import type {
	EntityDetail,
	EntityHistory,
	HistoryEntry,
} from "@mocodb/game-data/api";
import type { ChangeType } from "@mocodb/game-data/records";
import { Tag } from "@mocodb/ui/components/tag";
import Link from "next/link";
import type * as React from "react";

import { SectionHead } from "@/components/game/bits";
import { FieldChanges } from "@/components/game/field-changes";
import { firstSeenNote } from "@/lib/game/history";
import { CHANGE_LABEL, CHANGE_TONE, releaseDay } from "@/lib/game/patches";

/** "Added in", "Changed in", "Removed in" before the version. */
const IN_VERSION: Record<ChangeType, string> = {
	added: "Added in",
	changed: "Changed in",
	removed: "Removed in",
};

function PatchLink({ version }: { version: string }) {
	return (
		<Link
			className="text-heading-accent underline decoration-3 underline-offset-4 hover:text-heading"
			href={`/patches/${encodeURIComponent(version)}`}
		>
			{version}
		</Link>
	);
}

/** One version of the history as a card: what happened, when, and the fields. */
function HistoryCard({
	children,
	day,
	title,
	type,
}: {
	children?: React.ReactNode;
	day?: string;
	title: React.ReactNode;
	type?: ChangeType;
}) {
	return (
		<li className="flex flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-[0_3px_0_var(--surface-lip)]">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				{type ? <Tag tone={CHANGE_TONE[type]}>{CHANGE_LABEL[type]}</Tag> : null}
				<p className="font-black font-heading text-heading text-xl uppercase leading-tight tracking-tight">
					{title}
				</p>
				{day ? (
					<p className="font-semibold text-muted-foreground text-sm">
						Released {releaseDay(day)}
					</p>
				) : null}
			</div>
			{children}
		</li>
	);
}

function EntryCard({
	entry,
	history,
}: {
	entry: HistoryEntry;
	history: EntityHistory;
}) {
	return (
		<HistoryCard
			day={entry.releasedAt}
			title={
				<>
					{IN_VERSION[entry.type]} <PatchLink version={entry.gameVersion} />
				</>
			}
			type={entry.type}
		>
			{entry.fields.length > 0 || entry.moreFields > 0 ? (
				<FieldChanges
					fields={entry.fields}
					linked={history.linked}
					moreFields={entry.moreFields}
				/>
			) : null}
		</HistoryCard>
	);
}

/**
 * The version history of a record, shared by the page of every kind: when it
 * came into the game (or "since <oldest version> or earlier" when it was
 * already in the oldest version mocodb read), each later version in which it
 * changed with its fields, and the version that removed it. Oldest first.
 */
export function HistorySection({
	history,
}: {
	history: EntityHistory | undefined;
}) {
	const entries = history ? [...history.entries].reverse() : [];
	return (
		<section className="flex flex-col gap-6">
			<SectionHead accent="history" tag="History" title="Version" tone="navy">
				<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
					What changed in each game version mocodb has read. Only content that
					is live in the game counts.
				</p>
			</SectionHead>
			{history ? (
				<ol className="flex max-w-3xl flex-col gap-4">
					{history.sinceOrEarlier ? (
						<HistoryCard
							title={
								<>
									In the game since <PatchLink version={history.firstVersion} />{" "}
									or earlier
								</>
							}
						/>
					) : null}
					{entries.map((entry) => (
						<EntryCard
							entry={entry}
							history={history}
							key={`${entry.gameVersion}-${entry.type}`}
						/>
					))}
				</ol>
			) : (
				<p className="font-semibold text-muted-foreground text-sm">
					The history could not be loaded.
				</p>
			)}
		</section>
	);
}

/**
 * Top of the page of a record that left the game: "Removed in <version>. This
 * page shows it as it was in <last version>." Nothing for a current record.
 */
export function RemovedNotice({ entity }: { entity: EntityDetail }) {
	const removedIn = entity.removedInVersion;
	if (!removedIn) {
		return null;
	}
	return (
		<div className="moco-bubble mb-8 max-w-2xl" data-tone="orange" role="note">
			<p className="font-black font-heading text-2xl uppercase leading-none tracking-tight">
				Removed in{" "}
				<Link
					className="underline decoration-3 underline-offset-4 hover:text-white/80"
					href={`/patches/${encodeURIComponent(removedIn)}`}
				>
					{removedIn}
				</Link>
				.
			</p>
			<p className="mt-2 font-semibold text-base/snug text-white/90">
				This page shows it as it was in {entity.gameVersion}.
			</p>
		</div>
	);
}

/** The version a page shows, and since when the record is in the data. */
export function VersionNote({ entity }: { entity: EntityDetail }) {
	const since = firstSeenNote(entity);
	return (
		<p className="font-semibold text-sm text-white/60 md:text-right">
			{entity.removedInVersion ? "Last in" : "Game version"}{" "}
			{entity.gameVersion}
			{since ? (
				<>
					<br />
					{since}
				</>
			) : null}
		</p>
	);
}
