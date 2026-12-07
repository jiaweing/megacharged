import { UI_ART_GROUPS } from "@mocodb/game-data/art";
import type { EntityRef, Stat } from "@mocodb/game-data/entity";
import type { FieldChange } from "@mocodb/game-data/field-diff";
import { ENTITY_KINDS } from "@mocodb/game-data/kinds";
import {
	CHANGE_TYPES,
	type GameChangeRecord,
	type GameEntityRecord,
	type GameVersionRecord,
	type MapImageRecord,
	type UiArtRecord,
} from "@mocodb/game-data/records";
import type {
	UpdateRunRecord,
	UpdateStateRecord,
} from "@mocodb/game-data/update";
import mongoose, { type Model } from "mongoose";

const { Schema, model, models } = mongoose;

/*
 * Every schema is typed with its explicit record interface from
 * @mocodb/game-data/records. Do not switch back to InferSchemaType or pass the
 * schemas as the untyped `mongoose.Schema`: inferring these schemas (Mixed and
 * [Mixed] paths plus the kind enum) and comparing the inferred Schema type with
 * the default one made `tsc --noEmit` on this package use over 20 GB.
 */

/** Link from one entity to another, stored inside the entity. */
const entityRefSchema = new Schema<EntityRef>(
	{
		key: { required: true, type: String },
		kind: { enum: [...ENTITY_KINDS], required: true, type: String },
	},
	{ _id: false }
);

/** One stat value with the table column it came from. */
const statSchema = new Schema<Stat>(
	{
		label: { required: true, type: String },
		source: { required: true, type: String },
		value: { required: true, type: Schema.Types.Mixed },
	},
	{ _id: false }
);

/**
 * One game entity as it was in one game version. The same `kind` + `key`
 * appears once per imported version so older versions stay for the diff page.
 */
const gameEntitySchema = new Schema<GameEntityRecord>(
	{
		art: { type: Schema.Types.Mixed },
		contentHash: { required: true, type: String },
		data: { default: {}, type: Schema.Types.Mixed },
		description: { type: String },
		descriptionKey: { type: String },
		firstSeenVersion: { required: true, type: String },
		gameVersion: { required: true, type: String },
		key: { required: true, type: String },
		kind: { enum: [...ENTITY_KINDS], required: true, type: String },
		lastSeenVersion: { required: true, type: String },
		name: { required: true, type: String },
		nameKey: { type: String },
		refs: { default: [], type: [entityRefSchema] },
		released: { default: false, required: true, type: Boolean },
		releaseRule: { required: true, type: String },
		searchText: { required: true, type: String },
		slug: { required: true, type: String },
		stats: { default: [], type: [statSchema] },
		variant: { type: String },
	},
	{ collection: "game_entities", minimize: false }
);
gameEntitySchema.index({ gameVersion: 1, key: 1, kind: 1 }, { unique: true });
gameEntitySchema.index({ gameVersion: 1, kind: 1, slug: 1 });
gameEntitySchema.index({ gameVersion: 1, kind: 1, released: 1 });

const gameVersionSchema = new Schema<GameVersionRecord>(
	{
		contentVersion: { required: true, type: String },
		counts: { default: {}, type: Schema.Types.Mixed },
		gameVersion: { required: true, type: String, unique: true },
		importedAt: { required: true, type: Date },
		importHash: { type: String },
		live: { type: Boolean },
		releasedAt: { type: Date },
		releasedCounts: { default: {}, type: Schema.Types.Mixed },
		unreadableFiles: { type: Number },
	},
	{ collection: "game_versions" }
);

/** One field of a changed record: its path, and the value before and after. */
const fieldChangeSchema = new Schema<FieldChange>(
	{
		after: { type: Schema.Types.Mixed },
		before: { type: Schema.Types.Mixed },
		path: { required: true, type: String },
	},
	{ _id: false, minimize: false }
);

/**
 * One released record that was added, changed or removed in a version against
 * the version before it by number. The importer recomputes these; the version
 * history and the patch pages read only this collection.
 */
const gameChangeSchema = new Schema<GameChangeRecord>(
	{
		fields: { default: [], type: [fieldChangeSchema] },
		gameVersion: { required: true, type: String },
		key: { required: true, type: String },
		kind: { enum: [...ENTITY_KINDS], required: true, type: String },
		moreFields: { default: 0, required: true, type: Number },
		name: { required: true, type: String },
		previousVersion: { required: true, type: String },
		slug: { required: true, type: String },
		type: { enum: [...CHANGE_TYPES], required: true, type: String },
		variant: { type: String },
	},
	{ collection: "game_changes", minimize: false }
);
gameChangeSchema.index({ gameVersion: 1, key: 1, kind: 1 }, { unique: true });
gameChangeSchema.index({ key: 1, kind: 1 });

/** Layout image of one map scene, rendered by tools/extract from the tile grid. */
const mapImageSchema = new Schema<MapImageRecord>(
	{
		gameVersion: { required: true, type: String },
		png: { required: true, type: Buffer },
		scene: { required: true, type: String },
	},
	{ collection: "game_map_images" }
);
mapImageSchema.index({ gameVersion: 1, scene: 1 }, { unique: true });

/** Map glyphs, currency and world icons of the game's UI, per version. */
const uiArtSchema = new Schema<UiArtRecord>(
	{
		art: { required: true, type: Schema.Types.Mixed },
		gameVersion: { required: true, type: String },
		group: { enum: [...UI_ART_GROUPS], required: true, type: String },
		label: { required: true, type: String },
		name: { required: true, type: String },
	},
	{ collection: "game_ui_art" }
);
uiArtSchema.index({ gameVersion: 1, name: 1 }, { unique: true });

/** The one state record of the automatic update job (tools/extract/update.ts). */
const updateStateSchema = new Schema<UpdateStateRecord>(
	{
		bundles: { default: [], type: Schema.Types.Mixed },
		checkedAt: { type: Date },
		fetches: { default: [], type: Schema.Types.Mixed },
		key: { required: true, type: String, unique: true },
		lastResult: { type: String },
		lastRunAt: { type: Date },
		notified: { default: [], type: [String] },
		storeVersion: { type: String },
		waitingFor: { type: String },
	},
	{ collection: "update_state" }
);

/** One run of the update job; the job keeps the last 50. */
const updateRunSchema = new Schema<UpdateRunRecord>(
	{
		accepted: { type: [String] },
		brakes: { type: Schema.Types.Mixed },
		bundle: { type: Schema.Types.Mixed },
		command: { required: true, type: String },
		counts: { type: Schema.Types.Mixed },
		database: { type: String },
		diff: { type: Schema.Types.Mixed },
		dryRun: { required: true, type: Boolean },
		endedAt: { required: true, type: Date },
		error: { type: String },
		exitCode: { required: true, type: Number },
		fetch: { type: Schema.Types.Mixed },
		gameVersion: { type: String },
		handover: { type: Schema.Types.Mixed },
		liveVersion: { type: String },
		newlyVisible: { type: Schema.Types.Mixed },
		note: { type: String },
		notify: { required: true, type: Boolean },
		releasedCounts: { type: Schema.Types.Mixed },
		result: { required: true, type: String },
		startedAt: { required: true, type: Date },
		steps: { default: [], type: Schema.Types.Mixed },
		storeVersion: { type: String },
		waitingFor: { type: String },
	},
	{ collection: "update_runs", minimize: false }
);
updateRunSchema.index({ startedAt: -1 });

/* Each model reuses the one hot reload already registered. */
export const GameEntityModel =
	(models.GameEntity as Model<GameEntityRecord> | undefined) ??
	model<GameEntityRecord>("GameEntity", gameEntitySchema);
export const GameChangeModel =
	(models.GameChange as Model<GameChangeRecord> | undefined) ??
	model<GameChangeRecord>("GameChange", gameChangeSchema);
export const GameVersionModel =
	(models.GameVersion as Model<GameVersionRecord> | undefined) ??
	model<GameVersionRecord>("GameVersion", gameVersionSchema);
export const MapImageModel =
	(models.MapImage as Model<MapImageRecord> | undefined) ??
	model<MapImageRecord>("MapImage", mapImageSchema);
export const UiArtModel =
	(models.UiArt as Model<UiArtRecord> | undefined) ??
	model<UiArtRecord>("UiArt", uiArtSchema);
export const UpdateStateModel =
	(models.UpdateState as Model<UpdateStateRecord> | undefined) ??
	model<UpdateStateRecord>("UpdateState", updateStateSchema);
export const UpdateRunModel =
	(models.UpdateRun as Model<UpdateRunRecord> | undefined) ??
	model<UpdateRunRecord>("UpdateRun", updateRunSchema);
