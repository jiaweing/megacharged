import type { KindCounts } from "@mocodb/game-data/records";
import type {
	BrakeName,
	NewlyVisible,
	UpdateBrake,
	UpdateDiffCounts,
	UpdateResult,
} from "@mocodb/game-data/update";
import { compareVersions } from "@mocodb/game-data/versions";

import type { ExtractManifest } from "../extract";
import { loadArtManifest } from "../import/art-links";
import { copyArtFiles } from "../import/art-store";
import { ExtractedData } from "../import/load";
import { manifestProblem } from "../import/names";
import {
	type PreparedImport,
	prepareImport,
	publishImport,
	unreadableFiles,
} from "../import/pipeline";
import { withImportLog } from "../import/run-log-store";
import {
	buildCounts,
	recomputeSeenVersions,
	type StoreHooks,
} from "../import/store";
import { withStoreLock } from "../import/store-lock";
import {
	type BrakeFigures,
	type BrakeInput,
	brakeNotes,
	evaluateBrakes,
	missingTables,
	trippedBrakes,
} from "./brakes";
import { compareWithLive, importHash } from "./compare";
import {
	heldKeys,
	type LiveSnapshot,
	loadLiveSnapshot,
	shownKeys,
	versionRecord,
} from "./live";
import type { StepRecorder } from "./measure";
import { UpdateFailure } from "./outcome";

/**
 * The import half of the job, shared by `import` and `run`: build the
 * records, decide "identical", run the brakes, diff against the live
 * version, then publish (unless it is a dry run).
 */

export interface ImportStepOptions {
	accept: readonly BrakeName[];
	artDir?: string;
	dryRun: boolean;
	force: boolean;
	/** Hold mode (MOCODB_UPDATE_NEW_RECORDS=hold). */
	hold: boolean;
	hooks?: StoreHooks;
	/** Where the import's JSON log line goes; stdout when not given. */
	log?: (line: string) => void;
	/**
	 * The only version taken (forced-import: the version this host waits
	 * for); any other is refused.
	 */
	onlyVersion?: string;
	steps: StepRecorder;
}

export interface ImportStepResult {
	brakes: UpdateBrake[];
	counts?: KindCounts;
	diff?: UpdateDiffCounts;
	gameVersion: string;
	liveVersion?: string;
	newlyVisible?: NewlyVisible[];
	/** Brakes that could not be checked, and why. */
	notes: string[];
	releasedCounts?: KindCounts;
	result: Extract<
		UpdateResult,
		"imported" | "identical" | "would-import" | "brake-tripped"
	>;
}

const pictures = (prepared: PreparedImport): number =>
	prepared.build.entities.filter((e) => e.released && e.art).length +
	prepared.ui.length;

const liveFigures = (
	live: LiveSnapshot | undefined
): BrakeFigures | undefined =>
	live && {
		counts: live.version.counts,
		pictures: live.pictures,
		releasedCounts: live.version.releasedCounts,
		/* A version imported before the count was kept has no baseline. */
		unreadable: live.version.unreadableFiles ?? undefined,
	};

/** The brakes and the notes on what they could not check. */
function brakesFor(input: BrakeInput, accept: readonly BrakeName[]) {
	return { brakes: evaluateBrakes(input, accept), notes: brakeNotes(input) };
}

/**
 * Refuses data whose versions or names are not what the extraction writes
 * (exit 13), and any other version than `onlyVersion` when that is given.
 */
function guardManifest(manifest: ExtractManifest, onlyVersion?: string): void {
	const problem = manifestProblem(manifest);
	if (problem) {
		throw new UpdateFailure(
			"refused",
			`the data was refused: ${problem}; nothing imported`
		);
	}
	if (onlyVersion && manifest.gameVersion !== onlyVersion) {
		throw new UpdateFailure(
			"refused",
			`the data holds ${manifest.gameVersion}, but only ${onlyVersion} (the version this host waits for) is taken; nothing imported`
		);
	}
}

/** Refuses an older version, and a changed re-import, unless forced. */
function guardVersion(
	gameVersion: string,
	live: LiveSnapshot | undefined,
	force: boolean
): void {
	if (force || !live) {
		return;
	}
	if (compareVersions(gameVersion, live.version.gameVersion) < 0) {
		throw new UpdateFailure(
			"failed",
			`${gameVersion} is older than the live ${live.version.gameVersion}; run with --force to import it anyway`
		);
	}
}

export async function importStep(
	dataDir: string,
	options: ImportStepOptions
): Promise<ImportStepResult> {
	const { steps } = options;
	const data = new ExtractedData(dataDir);
	guardManifest(data.manifest, options.onlyVersion);
	const { gameVersion } = data.manifest;
	const live = await steps.run("compare", loadLiveSnapshot);
	const liveVersion = live?.version.gameVersion;
	guardVersion(gameVersion, live, options.force);
	const missing = missingTables(dataDir);
	if (missing.length > 0 && !options.accept.includes("missing-table")) {
		/* The records cannot be built; every brake that needs no build is checked. */
		const checked = brakesFor(
			{
				hasArtManifest: loadArtManifest(dataDir) !== undefined,
				live: liveFigures(live),
				missingTables: missing,
				unreadable: unreadableFiles(data),
			},
			options.accept
		);
		return { ...checked, gameVersion, liveVersion, result: "brake-tripped" };
	}
	const prepared = await steps.run("build", () =>
		prepareImport(data, {
			holdAgainst: options.hold ? shownKeys(live) : undefined,
			keepHeld: heldKeys(live),
			keepSlugs: live?.records,
		})
	);
	const hash = importHash(prepared);
	const { counts, releasedCounts } = buildCounts(prepared.build);
	const base = { counts, gameVersion, liveVersion, releasedCounts };
	const target = await versionRecord(gameVersion);
	if (target && target.live !== false && target.importHash === hash) {
		if (!options.dryRun) {
			if (prepared.art && options.artDir) {
				copyArtFiles(dataDir, options.artDir, prepared.needed);
			}
			/* Repairs a run that died between the live mark and this step. */
			await withStoreLock(recomputeSeenVersions);
		}
		return { ...base, brakes: [], notes: [], result: "identical" };
	}
	if (target && target.live !== false && !options.force) {
		throw new UpdateFailure(
			"failed",
			`${gameVersion} is live with other content; run with --force to replace it`
		);
	}
	const comparison = compareWithLive(prepared.build.entities, live?.records);
	const checked = brakesFor(
		{
			counts,
			hasArtManifest: prepared.art !== undefined,
			live: liveFigures(live),
			missingTables: missing,
			pictures: pictures(prepared),
			releasedCounts,
			unreadable: unreadableFiles(data),
		},
		options.accept
	);
	const outcome = { ...base, ...comparison, ...checked };
	if (trippedBrakes(checked.brakes).length > 0) {
		return { ...outcome, result: "brake-tripped" };
	}
	if (options.dryRun) {
		return { ...outcome, result: "would-import" };
	}
	await steps.run("import", () =>
		withImportLog(
			{ gameVersion, tool: "update.ts", write: options.log },
			async (log) => {
				await log.compare(prepared);
				return await publishImport(prepared, {
					artDir: options.artDir,
					hooks: options.hooks,
					importHash: hash,
				});
			}
		)
	);
	return { ...outcome, result: "imported" };
}
