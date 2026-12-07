"use client";

import type {
	DiffChange,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { KindTile } from "@/components/game/bits";
import {
	CHANGE_LABEL,
	CHANGE_TYPES,
	type ChangeType,
	diffSize,
	groupByKind,
	importedOn,
	kindCounts,
	neighbours,
	versionTotal,
} from "@/lib/game/patches";
import type { KindGlyphs } from "@/lib/map/glyphs";
import { type DiffStatus, useDiff } from "@/lib/screen/use-diff";

const number = new Intl.NumberFormat("en");

const HEAD =
	"font-bold font-label text-[0.7rem] text-muted-foreground uppercase tracking-wider";
const BACK =
	"flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";
const ROW =
	"flex w-full items-center gap-2.5 rounded-xl bg-muted p-2 text-left text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none";
const NOTE = "font-label font-medium text-muted-foreground text-xs/snug";

const CHANGE_NOTE: Record<ChangeType, string> = {
	added: "New in this version, or released in it for the first time.",
	changed: "Names, text, stats or map data differ from the version before.",
	removed: "Live in the version before, gone or no longer released now.",
};

/** The colour each kind of change counts in. */
const CHANGE_INK: Record<ChangeType, string> = {
	added: "text-moco-teal",
	changed: "text-count",
	removed: "text-moco-action",
};

/** One line on what a version changed, for its row in the list. */
function changeLine(diff?: VersionDiff): string {
	if (!diff) {
		return "";
	}
	if (!diff.previousVersion) {
		return "First version in mocodb, the one later versions are compared with.";
	}
	if (diffSize(diff) === 0) {
		return `No released content changed since ${diff.previousVersion}.`;
	}
	return CHANGE_TYPES.filter((type) => diff[type].length > 0)
		.map(
			(type) =>
				`${number.format(diff[type].length)} ${CHANGE_LABEL[type].toLowerCase()}`
		)
		.join(", ");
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
	const { diff } = useDiff(info.gameVersion);
	const line = changeLine(diff);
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
					Read {importedOn(info)}, {number.format(versionTotal(info))} released
					entries.
				</span>
				{line ? (
					<span className="mt-1 block font-label font-semibold text-foreground text-xs/snug">
						{line}
					</span>
				) : null}
			</span>
			<ChevronRightIcon
				aria-hidden="true"
				className="mt-1 size-4 shrink-0 stroke-3 text-muted-foreground"
			/>
		</button>
	);
}

/** Every game version mocodb has read, newest first. */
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
					{number.format(versions.length)}
				</span>
			</div>
			<p className={NOTE}>
				Each game version mocodb has read, compared with the one before it. Only
				content that is live in the game counts.
			</p>
			<ol className="flex flex-col gap-2">
				{versions.map((info) => (
					<li key={info.gameVersion}>
						<VersionRow
							info={info}
							latest={info.gameVersion === latest}
							onOpen={() => onOpenVersion(info.gameVersion)}
						/>
					</li>
				))}
			</ol>
		</div>
	);
}

function Changes({
	items,
	onOpenRecord,
	type,
}: {
	items: DiffChange[];
	onOpenRecord: (change: DiffChange) => void;
	type: ChangeType;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={cn(HEAD, "px-1")}>
				{CHANGE_LABEL[type]},{" "}
				<span className={CHANGE_INK[type]}>{number.format(items.length)}</span>
			</h3>
			<p className={cn(NOTE, "px-1")}>{CHANGE_NOTE[type]}</p>
			{groupByKind(items).map((group) => (
				<div className="flex flex-col gap-1.5 px-1" key={group.kind}>
					<h4 className="font-bold font-label text-foreground text-xs">
						{KIND_INFO[group.kind].plural},{" "}
						<span className="text-count">
							{number.format(group.items.length)}
						</span>
					</h4>
					<ul className="flex flex-wrap gap-1.5">
						{group.items.map((item) => (
							<li key={`${item.kind}:${item.key}`}>
								{type === "removed" ? (
									// Gone from the latest data, so there is no record to open.
									<span className="inline-flex gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 font-label font-semibold text-muted-foreground text-xs line-through decoration-2">
										{item.name}
										{item.variant ? <span>{item.variant}</span> : null}
									</span>
								) : (
									<button
										className="inline-flex gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 font-label font-semibold text-foreground text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
										onClick={() => onOpenRecord(item)}
										type="button"
									>
										{item.name}
										{item.variant ? (
											<span className="text-muted-foreground">
												{item.variant}
											</span>
										) : null}
									</button>
								)}
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}

const LATEST_TAG =
	"rounded-md bg-moco-teal px-1.5 py-0.5 font-bold font-label text-[#04260f] text-[0.7rem] uppercase leading-none tracking-wide";
const STEP_BUTTON =
	"flex h-8 items-center gap-1 rounded-lg bg-muted font-bold font-label text-foreground text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";
const PLAIN_NOTE =
	"rounded-xl bg-muted p-3 font-label font-medium text-foreground text-sm/snug";

/** The numbers of a version and the way to the ones next to it. */
function VersionFacts({
	info,
	onOpenVersion,
	versions,
}: {
	info: VersionInfo;
	onOpenVersion: (version: string) => void;
	versions: VersionInfo[];
}) {
	const { newer, older } = neighbours(versions, info.gameVersion);
	return (
		<>
			<dl className="grid grid-cols-2 gap-2">
				<div className="flex flex-col gap-1 rounded-xl bg-moco-action p-3 text-white">
					<dd className="font-black font-heading text-2xl tabular-nums leading-none">
						{number.format(versionTotal(info))}
					</dd>
					<dt className="font-label font-semibold text-xs">Released entries</dt>
				</div>
				<div className="flex flex-col gap-1 rounded-xl bg-muted p-3">
					<dd className="font-black font-heading text-2xl text-heading tabular-nums leading-none">
						{importedOn(info)}
					</dd>
					<dt className="font-label font-semibold text-muted-foreground text-xs">
						Read by mocodb, content {info.contentVersion}
					</dt>
				</div>
			</dl>
			<div className="flex flex-wrap gap-2 empty:hidden">
				{older ? (
					<button
						className={cn(STEP_BUTTON, "pr-3 pl-2")}
						onClick={() => onOpenVersion(older)}
						type="button"
					>
						<ChevronLeftIcon className="size-3.5 stroke-3" />
						Older, {older}
					</button>
				) : null}
				{newer ? (
					<button
						className={cn(STEP_BUTTON, "pr-2 pl-3")}
						onClick={() => onOpenVersion(newer)}
						type="button"
					>
						Newer, {newer}
						<ChevronRightIcon className="size-3.5 stroke-3" />
					</button>
				) : null}
			</div>
		</>
	);
}

/** What a version changed against the one before it, or why nothing is listed. */
function VersionChanges({
	diff,
	onOpenRecord,
}: {
	diff: VersionDiff;
	onOpenRecord: (change: DiffChange) => void;
}) {
	if (!diff.previousVersion) {
		return (
			<p className={PLAIN_NOTE}>
				This is the first version mocodb read, so it is the one later versions
				are compared with.
			</p>
		);
	}
	if (diffSize(diff) === 0) {
		return (
			<p className={PLAIN_NOTE}>
				No released content changed since {diff.previousVersion}.
			</p>
		);
	}
	return (
		<>
			{CHANGE_TYPES.filter((type) => diff[type].length > 0).map((type) => (
				<Changes
					items={diff[type]}
					key={type}
					onOpenRecord={onOpenRecord}
					type={type}
				/>
			))}
		</>
	);
}

/** Why the changes of a version are not on screen. */
function DiffNotice({
	status,
	version,
}: {
	status: DiffStatus;
	version: string;
}) {
	if (status === "loading") {
		return (
			<p aria-live="polite" className={NOTE}>
				Loading what changed.
			</p>
		);
	}
	if (status === "error") {
		return (
			<p className={PLAIN_NOTE}>
				What changed in {version} did not load. The game data server did not
				answer.
			</p>
		);
	}
	if (status === "missing") {
		return (
			<p className={PLAIN_NOTE}>mocodb has not read a version {version}.</p>
		);
	}
	return null;
}

/** Every kind with records in a version, each opening its list. */
function LiveKinds({
	glyphs,
	info,
	onOpenKind,
	open,
}: {
	glyphs: KindGlyphs;
	info: VersionInfo;
	onOpenKind: (kind: EntityKind) => void;
	/** The lists show the latest data, so only the latest version opens them. */
	open: boolean;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={cn(HEAD, "px-1")}>Live in {info.gameVersion}</h3>
			<ul className="grid grid-cols-2 gap-2">
				{kindCounts(info).map(({ count, kind }) => (
					<li key={kind}>
						<button
							className={cn(ROW, "disabled:hover:bg-muted")}
							disabled={!open}
							onClick={() => onOpenKind(kind)}
							type="button"
						>
							<KindTile
								className="rotate-0 [&_img]:rotate-0 [&_span]:rotate-0"
								glyph={glyphs[kind]}
								kind={kind}
								plate
								size="sm"
							/>
							<span className="min-w-0 flex-1">
								<span className="block text-balance font-black font-heading text-[0.95rem] text-heading uppercase leading-none tracking-tight">
									{KIND_INFO[kind].plural}
								</span>
								<span className="mt-1 block font-bold font-label text-count text-xs tabular-nums leading-none">
									{number.format(count)}
								</span>
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

/** One game version: what it changed and what is live in it. */
export function VersionView({
	glyphs,
	latest,
	onBack,
	onOpenKind,
	onOpenRecord,
	onOpenVersion,
	seed,
	version,
	versions,
}: {
	glyphs: KindGlyphs;
	latest?: string;
	onBack: () => void;
	onOpenKind: (kind: EntityKind) => void;
	onOpenRecord: (change: DiffChange) => void;
	onOpenVersion: (version: string) => void;
	/** The diff the page was opened with, when it is this version's. */
	seed?: VersionDiff;
	version: string;
	versions: VersionInfo[];
}) {
	const { diff, status } = useDiff(version, seed);
	const info = versions.find((item) => item.gameVersion === version);
	const isLatest = version === latest;

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-2">
				<button
					aria-label="Back to every game version"
					className={BACK}
					onClick={onBack}
					type="button"
				>
					<ChevronLeftIcon className="size-4.5 stroke-3" />
				</button>
				<h2 className="min-w-0 flex-1 truncate text-2xl">Version {version}</h2>
				{isLatest ? <span className={LATEST_TAG}>Latest</span> : null}
			</div>

			{info ? (
				<VersionFacts
					info={info}
					onOpenVersion={onOpenVersion}
					versions={versions}
				/>
			) : null}
			<DiffNotice status={status} version={version} />
			{diff ? <VersionChanges diff={diff} onOpenRecord={onOpenRecord} /> : null}
			{info ? (
				<LiveKinds
					glyphs={glyphs}
					info={info}
					onOpenKind={onOpenKind}
					open={isLatest}
				/>
			) : null}
		</div>
	);
}
