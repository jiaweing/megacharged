"use client";

import type { ChangeCounts, VersionInfo } from "@mocodb/game-data/api";
import { CHANGE_TYPES } from "@mocodb/game-data/records";
import { cn } from "@mocodb/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import {
	CHANGE_LABEL,
	countTotal,
	importedOn,
	releaseDay,
	splitQuiet,
	versionTotal,
} from "@/lib/game/patches";
import { useTimeZone } from "@/lib/use-time-zone";

import { BACK, LATEST_TAG, NOTE, number, ROW } from "./panel-styles";

/** The list of every game version Megacharged has read, in the versions panel. */

/** One line on what a version changed, from the counts the version list carries. */
function changeLine(
	changes: ChangeCounts | undefined,
	previousVersion: string | undefined
): string {
	if (!(previousVersion && changes)) {
		return "First version in Megacharged, the one later versions are compared with.";
	}
	if (countTotal(changes) === 0) {
		return `Nothing released changed since ${previousVersion}.`;
	}
	return CHANGE_TYPES.filter((type) => changes[type] > 0)
		.map(
			(type) =>
				`${number.format(changes[type])} ${CHANGE_LABEL[type].toLowerCase()}`
		)
		.join(", ");
}

/** "Released 1 Dec 2026. Read 3 Dec 2026, 870 released entries." */
function versionFacts(info: VersionInfo, timeZone: string): string {
	const released = info.releasedAt
		? `Released ${releaseDay(info.releasedAt)}. `
		: "";
	return `${released}Read ${importedOn(info, timeZone)}, ${number.format(versionTotal(info))} released entries.`;
}

function VersionRow({
	info,
	latest,
	onOpen,
}: {
	info: VersionInfo;
	latest: boolean;
	onOpen: () => void;
}) {
	const timeZone = useTimeZone();
	return (
		<button
			className={cn(ROW, "items-start gap-3 p-3")}
			onClick={onOpen}
			type="button"
		>
			<span className="min-w-0 flex-1">
				<span className="flex items-center gap-2">
					<span className="font-black font-heading text-2xl text-heading uppercase leading-none tracking-tight">
						{info.gameVersion}
					</span>
					{latest ? <span className={LATEST_TAG}>Latest</span> : null}
				</span>
				<span className="mt-1.5 block font-label font-medium text-muted-foreground text-xs/snug">
					{versionFacts(info, timeZone)}
				</span>
				<span className="mt-1 block font-label font-semibold text-foreground text-xs/snug">
					{changeLine(info.changes, info.previousVersion)}
				</span>
			</span>
			<ChevronRightIcon
				aria-hidden="true"
				className="mt-1 size-4 shrink-0 stroke-3 text-muted-foreground"
			/>
		</button>
	);
}

/** Every game version Megacharged has read, newest first. */
export function VersionList({
	latest,
	onBack,
	onOpenVersion,
	versions,
}: {
	latest?: string;
	onBack: () => void;
	onOpenVersion: (version: string) => void;
	versions: VersionInfo[];
}) {
	const { changed, quiet } = splitQuiet(versions);
	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center gap-2">
				<button
					aria-label="Back to every kind"
					className={BACK}
					onClick={onBack}
					type="button"
				>
					<ChevronLeftIcon className="size-4.5 stroke-3" />
				</button>
				<h2 className="min-w-0 flex-1 truncate text-2xl">Game versions</h2>
				<span className="font-bold font-label text-count text-sm tabular-nums">
					{number.format(changed.length)}
				</span>
			</div>
			<p className={NOTE}>
				Each game version Megacharged has read, compared with the one before it.
				Only content that is live in the game counts.
			</p>
			<ol className="flex flex-col gap-2">
				{changed.map((info) => (
					<li key={info.gameVersion}>
						<VersionRow
							info={info}
							latest={info.gameVersion === latest}
							onOpen={() => onOpenVersion(info.gameVersion)}
						/>
					</li>
				))}
			</ol>
			{quiet.length > 0 ? (
				<p className={NOTE}>
					{quiet.length === 1 ? "Version" : "Versions"}{" "}
					{quiet.map((info) => info.gameVersion).join(", ")} changed nothing
					that is live in the game, so{" "}
					{quiet.length === 1 ? "it is" : "they are"} left out of this list.
				</p>
			) : null}
		</div>
	);
}
