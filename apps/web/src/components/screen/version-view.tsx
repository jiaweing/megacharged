"use client";

import type { ChangeCounts, VersionInfo } from "@mocodb/game-data/api";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { CHANGE_TYPES, type ChangeType } from "@mocodb/game-data/records";
import { cn } from "@mocodb/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { memo, startTransition, useEffect, useMemo, useState } from "react";

import { KindTile } from "@/components/game/bits";
import { ShownChanges } from "@/components/game/field-changes";
import {
	LoadingShape,
	ShapeBox,
	useInShape,
} from "@/components/loading-shape";
import { RecordStill } from "@/components/records/record-still";
import { iconUrlOf } from "@/lib/asset";
import { cutSections, drawSteps, type PatchView } from "@/lib/game/patch-view";
import {
	CHANGE_LABEL,
	type ChangeSection,
	countTotal,
	importedOn,
	kindCounts,
	neighbours,
	type PatchItem,
	releaseDay,
	versionTotal,
} from "@/lib/game/patches";
import type { KindGlyphs } from "@/lib/map/glyphs";
import { fillerName } from "@/lib/screen/filler";
import { type DiffStatus, useDiff } from "@/lib/screen/use-diff";
import { useTimeZone } from "@/lib/use-time-zone";

import {
	BACK,
	HEAD,
	LATEST_TAG,
	NOTE,
	number,
	PLAIN_NOTE,
	ROW,
} from "./panel-styles";

/** One game version in the versions panel: what it changed and what is live in it. */

const CHANGE_NOTE: Record<ChangeType, string> = {
	added: "New in this version, or released in it for the first time.",
	changed: "Names, text, stats or map data differ from the version before.",
	removed:
		"Live in the version before, gone or no longer released now. Each opens as it was last.",
};

/** The colour each kind of change counts in. */
const CHANGE_INK: Record<ChangeType, string> = {
	added: "text-moco-teal",
	changed: "text-count",
	removed: "text-moco-action",
};

const CHIP =
	"inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 font-label font-semibold text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";
const STEP_BUTTON =
	"flex h-8 items-center gap-1 rounded-lg bg-muted font-bold font-label text-foreground text-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60";

/**
 * The 2D icon of a change, the small fallback of its still. An icon that does
 * not load leaves only the name, also when it failed before the page was live.
 */
function ChangeIcon({ item }: { item: PatchItem }) {
	const icon = iconUrlOf(item, 96);
	const [failed, setFailed] = useState<string>();
	return icon && icon !== failed ? (
		// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: an error is an image event, not an interaction
		<img
			alt=""
			className="size-6 shrink-0 rounded-md object-contain"
			decoding="async"
			height={24}
			loading="lazy"
			onError={() => setFailed(icon)}
			ref={(image) => {
				if (image?.complete && image.naturalWidth === 0) {
					setFailed(icon);
				}
			}}
			src={icon}
			width={24}
		/>
	) : null;
}

/** The picture at the start of a change's chip: its 3D still, else its icon. */
function ChangePicture({ item }: { item: PatchItem }) {
	if (useInShape()) {
		return <ShapeBox className="size-6 rounded-md" />;
	}
	return item.still ? (
		<RecordStill
			className="size-6 rounded-md bg-moco-night"
			fallback={<ChangeIcon item={item} />}
			sizes="24px"
			still={item.still}
		/>
	) : (
		<ChangeIcon item={item} />
	);
}

interface ChangeProps {
	item: PatchItem;
	onOpenRecord: (change: PatchItem) => void;
}

/** An added or removed record (struck through) as a chip that opens it. */
function RecordChipView({
	item,
	onOpenRecord,
	removed,
}: ChangeProps & { removed: boolean }) {
	return (
		<button
			className={cn(
				CHIP,
				removed
					? "text-muted-foreground line-through decoration-2"
					: "text-foreground"
			)}
			onClick={() => onOpenRecord(item)}
			type="button"
		>
			<ChangePicture item={item} />
			{item.name}
			{item.variant ? (
				<span className="text-muted-foreground">{item.variant}</span>
			) : null}
		</button>
	);
}

/** A changed record with its field changes. */
function ChangedItemView({ item, onOpenRecord }: ChangeProps) {
	return (
		<li className="flex flex-col gap-2 rounded-xl bg-muted/45 p-2">
			<button
				className={cn(CHIP, "self-start text-foreground")}
				onClick={() => onOpenRecord(item)}
				type="button"
			>
				<ChangePicture item={item} />
				{item.name}
				{item.variant ? (
					<span className="text-muted-foreground">{item.variant}</span>
				) : null}
			</button>
			{item.changes ? <ShownChanges changes={item.changes} /> : null}
		</li>
	);
}

// Each step of a long version leaves the changes drawn before it alone.
const RecordChip = memo(RecordChipView);
const ChangedItem = memo(ChangedItemView);

function Changes({
	onOpenRecord,
	section: { count, groups, type },
}: {
	onOpenRecord: (change: PatchItem) => void;
	section: ChangeSection;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={cn(HEAD, "px-1")}>
				{CHANGE_LABEL[type]},{" "}
				<span className={CHANGE_INK[type]}>{number.format(count)}</span>
			</h3>
			<p className={cn(NOTE, "px-1")}>{CHANGE_NOTE[type]}</p>
			{groups.map((group) => (
				<div className="flex flex-col gap-1.5 px-1" key={group.kind}>
					<h4 className="font-bold font-label text-foreground text-xs">
						{KIND_INFO[group.kind].plural},{" "}
						<span className="text-count">{number.format(group.total)}</span>
					</h4>
					{type === "changed" ? (
						<ul className="flex flex-col gap-2">
							{group.items.map((item) => (
								<ChangedItem
									item={item}
									key={`${item.kind}:${item.key}`}
									onOpenRecord={onOpenRecord}
								/>
							))}
						</ul>
					) : (
						<ul className="flex flex-wrap gap-1.5">
							{group.items.map((item) => (
								<li key={`${item.kind}:${item.key}`}>
									<RecordChip
										item={item}
										onOpenRecord={onOpenRecord}
										removed={type === "removed"}
									/>
								</li>
							))}
						</ul>
					)}
				</div>
			))}
		</section>
	);
}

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
	const read = importedOn(info, useTimeZone());
	const day = info.releasedAt ? releaseDay(info.releasedAt) : read;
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
						{day}
					</dd>
					<dt className="font-label font-semibold text-muted-foreground text-xs">
						{info.releasedAt
							? `Released in the store, read by Megacharged ${read}`
							: `Read by Megacharged, content ${info.contentVersion}`}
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

/** Changes a version opens with: more than a screen of them. */
const FIRST_CHANGES = 40;

/** How long after it opened the rest of its changes start to be drawn. A version can have a thousand. */
const REST_MS = 1500;

/** Rows drawn in one step from then on. A thousand changes in one go is one long task on a slow phone. */
const STEP_ROWS = 40;

/** Between two steps a tap or a scroll gets its turn. */
const STEP_MS = 20;

/** What a version changed against the one before it, or why nothing is listed. */
function VersionChanges({
	diff: { previousVersion, sections },
	onOpenRecord,
}: {
	diff: PatchView;
	onOpenRecord: (change: PatchItem) => void;
}) {
	const [step, setStep] = useState(0);
	const steps = useMemo(
		() => drawSteps(sections, FIRST_CHANGES, STEP_ROWS),
		[sections]
	);
	const shown = useMemo(
		() => cutSections(sections, steps[step]),
		[sections, step, steps]
	);
	useEffect(() => {
		if (step >= steps.length - 1) {
			return;
		}
		const timer = setTimeout(
			() => startTransition(() => setStep(step + 1)),
			step === 0 ? REST_MS : STEP_MS
		);
		return () => clearTimeout(timer);
	}, [step, steps]);
	if (!previousVersion) {
		return (
			<p className={PLAIN_NOTE}>
				This is the first version Megacharged read, so it is the one later
				versions are compared with.
			</p>
		);
	}
	if (sections.length === 0) {
		return (
			<p className={PLAIN_NOTE}>
				No released content changed since {previousVersion}.
			</p>
		);
	}
	return (
		<>
			{shown.map((section) => (
				<Changes
					key={section.type}
					onOpenRecord={onOpenRecord}
					section={section}
				/>
			))}
		</>
	);
}

const noop = () => undefined;

/** What changed in a record of a loading shape. */
const FILLER_CHANGES: PatchItem["changes"] = {
	rows: [
		{
			after: { text: "New text" },
			before: { text: "Old text" },
			label: "Name",
			path: "name",
		},
	],
};

/** Changes for a loading shape: the known counts, with as many rows as a version opens with. */
function fillerSections(counts: ChangeCounts): ChangeSection[] {
	const kind: EntityKind = "outfit";
	const sections: ChangeSection[] = [];
	let left = FIRST_CHANGES;
	for (const type of CHANGE_TYPES) {
		const count = counts[type];
		const items = Array.from(
			{ length: Math.min(count, left) },
			(_, index): PatchItem => ({
				changes: type === "changed" ? FILLER_CHANGES : undefined,
				key: `${type}-${index}`,
				kind,
				name: fillerName(kind, index),
				slug: "",
			})
		);
		left -= items.length;
		if (count > 0) {
			sections.push({
				count,
				groups: items.length > 0 ? [{ items, kind, total: count }] : [],
				type,
			});
		}
	}
	return sections;
}

/** What a version changed, on its way: as many changes as the versions list says it has. */
function ChangesShape({ counts }: { counts?: ChangeCounts }) {
	return (
		<LoadingShape
			className="flex flex-col gap-4"
			label="Loading what changed."
		>
			{counts && countTotal(counts) > 0 ? (
				fillerSections(counts).map((section) => (
					<Changes
						key={section.type}
						onOpenRecord={noop}
						section={section}
					/>
				))
			) : (
				<p className={PLAIN_NOTE}>
					No released content changed since the version before.
				</p>
			)}
		</LoadingShape>
	);
}

/** The shape of the changes on their way, or why they are not on screen. */
function DiffNotice({
	counts,
	status,
	version,
}: {
	counts?: ChangeCounts;
	status: DiffStatus;
	version: string;
}) {
	if (status === "loading") {
		return <ChangesShape counts={counts} />;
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
			<p className={PLAIN_NOTE}>
				Megacharged has not read a version {version}.
			</p>
		);
	}
	return null;
}

/** Every kind with records in a version, each opening its list. */
function LiveKinds({
	glyphs,
	info,
	onOpenKind,
}: {
	glyphs: KindGlyphs;
	info: VersionInfo;
	onOpenKind: (kind: EntityKind) => void;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={cn(HEAD, "px-1")}>Live in {info.gameVersion}</h3>
			<ul className="grid grid-cols-2 gap-2">
				{kindCounts(info).map(({ count, kind }) => (
					<li key={kind}>
						<button
							className={ROW}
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

/** One game version: what it changed and, for the latest, what is live in it. */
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
	onOpenRecord: (change: PatchItem) => void;
	onOpenVersion: (version: string) => void;
	/** The diff the page was opened with, when it is this version's. */
	seed?: PatchView;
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
			<DiffNotice counts={info?.changes} status={status} version={version} />
			{diff ? (
				<VersionChanges diff={diff} key={version} onOpenRecord={onOpenRecord} />
			) : null}
			{/* The lists show the latest data, so only the latest version opens them. */}
			{info && isLatest ? (
				<LiveKinds glyphs={glyphs} info={info} onOpenKind={onOpenKind} />
			) : null}
		</div>
	);
}
