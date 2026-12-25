"use client";

import type { EntityDetail, HistoryEntry } from "@mocodb/game-data/api";
import type { ChangeType } from "@mocodb/game-data/records";
import { patchHref } from "@mocodb/game-data/site";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { FieldChanges } from "@/components/game/field-changes";
import { LoadingShape } from "@/components/loading-shape";
import { firstSeenNote } from "@/lib/game/history";
import { shownEntries } from "@/lib/game/history-tidy";
import { CHANGE_TONE, releaseDay } from "@/lib/game/patches";
import { useHistory } from "@/lib/screen/use-history";

import { NOTE, PLAIN_NOTE } from "./panel-styles";
import { Section } from "./record-bits";

/**
 * A record's place in the game versions Megacharged has read: the note on a
 * record that left the game, its history once there are two versions to
 * compare, and the version line at the foot of the panel.
 */

/** "Added in", "Changed in", "Removed in" before the version. */
const IN_VERSION: Record<ChangeType, string> = {
	added: "Added in",
	changed: "Changed in",
	removed: "Removed in",
};

/** The ink of each kind of change, matching its tag on the patch pages. */
const TONE_INK: Record<(typeof CHANGE_TONE)[ChangeType], string> = {
	amber: "text-count",
	mint: "text-moco-teal",
	orange: "text-moco-action",
};

function VersionLink({ version }: { version: string }) {
	return (
		<Link
			className="text-heading-accent underline decoration-2 underline-offset-2 hover:text-heading"
			href={patchHref(version) as Route}
		>
			{version}
		</Link>
	);
}

function HistoryItem({
	children,
	day,
	title,
}: {
	children?: ReactNode;
	day?: string;
	title: ReactNode;
}) {
	return (
		<li className="flex flex-col gap-2 rounded-xl bg-muted p-3">
			<p className="font-bold font-label text-foreground text-sm/snug">
				{title}
			</p>
			{day ? <p className={NOTE}>Released {releaseDay(day)}</p> : null}
			{children}
		</li>
	);
}

function EntryItem({
	back,
	entry,
	kind,
	linked,
}: {
	/** An "added" that follows a removal: the record came back to the game. */
	back: boolean;
	entry: HistoryEntry;
	kind: EntityDetail["kind"];
	linked: Parameters<typeof FieldChanges>[0]["linked"];
}) {
	return (
		<HistoryItem
			day={entry.releasedAt}
			title={
				<>
					<span className={TONE_INK[CHANGE_TONE[entry.type]]}>
						{back ? "Back in" : IN_VERSION[entry.type]}
					</span>{" "}
					<VersionLink version={entry.gameVersion} />
				</>
			}
		>
			{entry.fields.length > 0 || entry.moreFields > 0 ? (
				<FieldChanges
					fields={entry.fields}
					kind={kind}
					linked={linked}
					moreFields={entry.moreFields}
				/>
			) : null}
		</HistoryItem>
	);
}

/** The room of a history on its way: most records have the one line. */
export function HistoryShape() {
	return (
		<Section title="Version history">
			<ol className="flex flex-col gap-1.5">
				<HistoryItem title="In the game since some version or earlier" />
			</ol>
		</Section>
	);
}

/**
 * When a record came into the game (or "since <oldest version> or earlier"
 * when it was already in the oldest version read), each later version in
 * which it changed with its fields, and the version that removed it. Oldest
 * first. Shown only once two game versions are in the data.
 */
export function RecordHistory({ entity }: { entity: EntityDetail }) {
	const { status, value: history } = useHistory(entity);
	if (status === "loading") {
		return (
			<LoadingShape label="Loading the version history.">
				<HistoryShape />
			</LoadingShape>
		);
	}
	if (status === "error") {
		return (
			<p className={PLAIN_NOTE}>
				The version history did not load. The game data server did not answer.
			</p>
		);
	}
	if (!history) {
		return null;
	}
	const entries = shownEntries(
		history.entries,
		entity.kind,
		history.linked
	).reverse();
	// A record with nothing to tell across versions gets no empty heading.
	if (entries.length === 0 && !history.sinceOrEarlier) {
		return null;
	}
	return (
		<Section title="Version history">
			<ol className="flex flex-col gap-1.5">
				{history.sinceOrEarlier ? (
					<HistoryItem
						title={
							<>
								In the game since <VersionLink version={history.firstVersion} />{" "}
								or earlier
							</>
						}
					/>
				) : null}
				{entries.map((entry, index) => (
					<EntryItem
						back={
							entry.type === "added" &&
							entries
								.slice(0, index)
								.some((before) => before.type === "removed")
						}
						entry={entry}
						key={`${entry.gameVersion}-${entry.type}`}
						kind={entity.kind}
						linked={history.linked}
					/>
				))}
			</ol>
		</Section>
	);
}

/**
 * Top of a record that left the game: "Removed in <version>. This shows it as
 * it was in <last version>." Nothing for a current record.
 */
export function RemovedNote({ entity }: { entity: EntityDetail }) {
	const removedIn = entity.removedInVersion;
	if (!removedIn) {
		return null;
	}
	return (
		<div className="moco-bubble" data-tone="orange" role="note">
			<p className="font-black font-heading text-lg uppercase leading-none tracking-tight">
				Removed in{" "}
				<Link
					className="underline decoration-2 underline-offset-2 hover:text-white/80"
					href={patchHref(removedIn) as Route}
				>
					{removedIn}
				</Link>
				.
			</p>
			<p className="mt-1.5 font-semibold text-sm/snug text-white/90">
				This shows it as it was in {entity.gameVersion}.
			</p>
		</div>
	);
}

/** The version the panel shows, and since when the record is in the data. */
export function VersionLine({ entity }: { entity: EntityDetail }) {
	const since = firstSeenNote(entity);
	return (
		<p className="font-label font-medium text-muted-foreground text-xs">
			{entity.removedInVersion ? "Last in" : "Game version"}{" "}
			{entity.gameVersion}.{since ? ` ${since}.` : ""}
		</p>
	);
}
