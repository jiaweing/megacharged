"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { showStats } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";

import { ImageViewer, ViewerTrigger } from "@/components/game/image-viewer";
import { ModelViewer } from "@/components/game/model-viewer";
import { RecordStill } from "@/components/records/record-still";
import {
	artOf,
	assetUrl,
	coverUrlOf,
	iconUrlOf,
	modelUrlOf,
	viewerSizeOf,
} from "@/lib/asset";
import { CREATURES, GEAR, PLACES } from "@/lib/map/entry-links";
import type { AtlasCampaign, Stage } from "@/lib/map/model";
import type { EntityStatus } from "@/lib/screen/use-entity";

import { PLAIN_NOTE } from "./panel-styles";
import { Numbers, type RecordActions } from "./record-bits";
import { CosmeticFacts, HowToGet } from "./record-cosmetic";
import { Places, Variants } from "./record-creature";
import { RecordDrops } from "./record-drops";
import { GearLevels } from "./record-gear";
import { RecordHistory, RemovedNote, VersionLine } from "./record-history";
import { RecordJobs } from "./record-jobs";
import { PlaceLists, Residents } from "./record-place";
import { SkinFacts, WeaponSkins } from "./record-skins";
import { QuestSteps, StoryChat } from "./record-story";
import { RecordTargets } from "./record-targets";

export type { RecordActions } from "./record-bits";

/**
 * One record beside the map: its picture or model, what it is, its numbers
 * and where it is found. Everything a record page used to hold lives here,
 * so no kind has a page of its own. Places it names are buttons that move
 * the map; other records it names open in this same panel.
 */

/**
 * Width of the still poster: the square fills the height of the model box,
 * 3/4 of the 24rem panel on a desktop and half the width of a phone.
 */
const POSTER_SIZES = "(min-width: 1024px) 18rem, 50vw";

/**
 * The picture on top: the live 3D model of any record that has one, with
 * the still of the model as its poster until it is drawn (and for good on a
 * device that does not draw 3D, see model-support.ts); else the game's art
 * of the record.
 */
export function RecordHero({ entity }: { entity: EntityDetail }) {
	const art = artOf(entity);
	const modelUrl = modelUrlOf(entity);
	const still = entity.still ?? art.still;
	const icon = iconUrlOf(entity);
	const cover = coverUrlOf(entity, 1280);
	const flat = icon ? (
		// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
		<img
			alt=""
			className="moco-record-picture size-[72%] object-contain"
			decoding="async"
			fetchPriority="high"
			height={256}
			src={icon}
			width={256}
		/>
	) : null;
	const poster = still ? (
		<RecordStill
			alt={entity.name}
			className="h-full max-w-full"
			eager
			fallback={flat}
			lead
			sizes={POSTER_SIZES}
			still={still}
		/>
	) : (
		flat
	);
	if (modelUrl) {
		return (
			<ModelViewer
				className="aspect-[4/3] w-full touch-pan-y rounded-xl max-lg:aspect-[2/1]"
				name={entity.name}
				url={assetUrl(modelUrl)}
			>
				{poster}
			</ModelViewer>
		);
	}
	if (still) {
		return (
			<div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-moco-night max-lg:aspect-[2/1]">
				{poster}
			</div>
		);
	}
	if (cover) {
		const picture = (imageRef?: (node: HTMLImageElement | null) => void) => (
			// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
			<img
				alt=""
				className="aspect-[5/2] w-full rounded-xl bg-moco-night object-cover"
				decoding="async"
				height={562}
				ref={imageRef}
				src={cover}
				width={1215}
			/>
		);
		const full = viewerSizeOf(entity);
		if (!full) {
			return picture();
		}
		return (
			<ImageViewer
				images={[
					{
						alt: entity.name,
						caption: entity.name,
						height: full.height,
						id: "cover",
						src: cover,
						width: full.width,
					},
				]}
				key={cover}
			>
				<ViewerTrigger
					className="rounded-xl"
					imageId="cover"
					label={`Open the picture of ${entity.name}`}
				>
					{picture}
				</ViewerTrigger>
			</ImageViewer>
		);
	}
	return flat ? (
		<div className="flex h-36 w-full items-center justify-center rounded-xl bg-moco-night lg:h-52 [&_img]:size-auto [&_img]:max-h-[84%] [&_img]:max-w-[84%]">
			{flat}
		</div>
	) : null;
}

/** Kind, variant and name of a record: the head of the panel and of the phone sheet. */
export function RecordTitle({
	compact = false,
	kind,
	name,
	variant,
}: {
	/** One line each, for the phone sheet's title row. */
	compact?: boolean;
	kind: EntityKind;
	name?: string;
	variant?: string;
}) {
	const info = KIND_INFO[kind];
	return (
		<header
			className={cn("flex min-w-0 flex-col", compact ? "gap-1" : "gap-1.5")}
		>
			<p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold font-label text-heading-accent text-xs uppercase tracking-wider">
				{info.label}
				{variant ? (
					<span className="rounded-md bg-muted px-1.5 py-0.5 text-foreground normal-case tracking-normal">
						{variant}
					</span>
				) : null}
			</p>
			<h2
				className={cn(
					"break-words",
					compact ? "line-clamp-2 text-xl" : "text-3xl"
				)}
			>
				{name ?? info.label}
			</h2>
		</header>
	);
}

/** Why there is no record to show yet, or at all. */
function RecordNotice({
	kind,
	onRetry,
	status,
}: {
	kind: EntityKind;
	onRetry: () => void;
	status: EntityStatus;
}) {
	const what = KIND_INFO[kind].label.toLowerCase();
	if (status === "loading") {
		return (
			<p
				aria-live="polite"
				className="font-label font-medium text-muted-foreground text-sm"
			>
				Loading this {what}.
			</p>
		);
	}
	if (status === "missing") {
		return (
			<p className={PLAIN_NOTE}>
				The game data has no released {what} at this address. It may have been
				renamed in a newer game version. Search for it by name.
			</p>
		);
	}
	if (status === "error") {
		return (
			<div className="flex flex-col items-start gap-3 rounded-xl bg-muted p-3">
				<p className="font-label font-medium text-foreground text-sm/snug">
					This {what} did not load. The game data server did not answer.
				</p>
				<button
					className="h-8 rounded-lg bg-moco-action px-3 font-bold font-label text-white text-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={onRetry}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}
	return null;
}

/** The sections only some kinds of record have. */
function KindSections({
	actions,
	campaigns,
	entity,
	stage,
}: {
	actions: RecordActions;
	campaigns?: readonly AtlasCampaign[];
	entity: EntityDetail;
	stage: Stage;
}) {
	const { kind } = entity;
	return (
		<>
			{CREATURES.includes(kind) ? (
				<>
					<Places actions={actions} entity={entity} stage={stage} />
					<Variants entity={entity} />
				</>
			) : null}
			<RecordDrops actions={actions} entity={entity} />
			<RecordTargets entity={entity} />
			{PLACES.includes(kind) ? (
				<Residents actions={actions} entity={entity} stage={stage} />
			) : null}
			<RecordJobs actions={actions} entity={entity} />
			{GEAR.includes(kind) ? <GearLevels entity={entity} /> : null}
			{kind === "weapon" ? (
				<WeaponSkins actions={actions} entity={entity} />
			) : null}
			{kind === "weaponSkin" ? (
				<SkinFacts actions={actions} entity={entity} />
			) : null}
			{kind === "outfit" || kind === "ride" ? (
				<CosmeticFacts entity={entity} />
			) : null}
			{kind === "weaponSkin" || kind === "outfit" || kind === "ride" ? (
				<HowToGet actions={actions} entity={entity} />
			) : null}
			{kind === "questline" ? (
				<QuestSteps actions={actions} entity={entity} />
			) : null}
			{kind === "storyQuest" ? (
				<StoryChat actions={actions} entity={entity} />
			) : null}
			{kind === "campaign" || kind === "world" ? (
				<PlaceLists actions={actions} campaigns={campaigns} entity={entity} />
			) : null}
		</>
	);
}

export function RecordPanel({
	actions,
	campaigns,
	entity,
	fallbackName,
	history = false,
	kind,
	onRetry,
	showHeader = true,
	stage,
	status,
}: {
	/** False where the screen already shows the title (the phone sheet). */
	showHeader?: boolean;
	/** Two or more game versions are in the data, so a record has a history to show. */
	history?: boolean;
	actions: RecordActions;
	/** The atlas's campaigns: a campaign's record numbers its areas as the story map does. */
	campaigns?: readonly AtlasCampaign[];
	entity?: EntityDetail;
	/** The name the list or search already knew, shown until the record is here. */
	fallbackName?: string;
	kind: EntityKind;
	onRetry: () => void;
	stage: Stage;
	status: EntityStatus;
}) {
	return (
		<div className="flex flex-col gap-4" data-record-status={status}>
			{showHeader ? (
				<RecordTitle
					kind={kind}
					name={entity?.name ?? fallbackName}
					variant={entity?.variant}
				/>
			) : null}

			<RecordNotice kind={kind} onRetry={onRetry} status={status} />

			{entity ? (
				<>
					<RemovedNote entity={entity} />
					{/* Keyed: another record opens in this same panel with a fresh picture. */}
					<RecordHero entity={entity} key={`${entity.kind}:${entity.slug}`} />
					{entity.description ? (
						<p className="whitespace-pre-line font-medium text-foreground/90 text-sm/relaxed">
							{entity.description}
						</p>
					) : null}
					<Numbers stats={showStats(entity.kind, entity.stats)} />
					<KindSections
						actions={actions}
						campaigns={campaigns}
						entity={entity}
						stage={stage}
					/>
					{history ? <RecordHistory entity={entity} /> : null}
					<VersionLine entity={entity} />
				</>
			) : null}
		</div>
	);
}
