import { ENTITY_KINDS } from "@mocodb/game-data/kinds";
import type {
	GameEntityRecord,
	GameVersionRecord,
	MapImageRecord,
} from "@mocodb/game-data/records";
import mongoose, { type Model, type Schema as SchemaOf } from "mongoose";

const { Schema, model, models } = mongoose;

/*
 * Every schema is typed with its explicit record interface from
 * @mocodb/game-data/records. Do not switch back to InferSchemaType or pass the
 * schemas as the untyped `mongoose.Schema`: inferring these schemas (Mixed and
 * [Mixed] paths plus the kind enum) and comparing the inferred Schema type with
 * the default one made `tsc --noEmit` on this package use over 20 GB.
 */

/**
 * One game entity as it was in one game version. The same `kind` + `key`
 * appears once per imported version so older versions stay for the diff page.
 */
const gameEntitySchema = new Schema<GameEntityRecord>(
	{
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
		refs: { default: [], type: [Schema.Types.Mixed] },
		released: { default: false, required: true, type: Boolean },
		releaseRule: { required: true, type: String },
		searchText: { required: true, type: String },
		slug: { required: true, type: String },
		stats: { default: [], type: [Schema.Types.Mixed] },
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
		releasedCounts: { default: {}, type: Schema.Types.Mixed },
	},
	{ collection: "game_versions" }
);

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

/** Reuses a model that hot reload already registered. */
const defineModel = <T>(name: string, schema: SchemaOf<T>): Model<T> =>
	(models[name] as Model<T> | undefined) ?? model<T>(name, schema);

export const GameEntityModel = defineModel("GameEntity", gameEntitySchema);
export const GameVersionModel = defineModel("GameVersion", gameVersionSchema);
export const MapImageModel = defineModel("MapImage", mapImageSchema);
