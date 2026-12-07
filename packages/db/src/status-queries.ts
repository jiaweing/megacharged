import type { StatusInfo } from "@mocodb/game-data/api";

import { latestVersion } from "./game-queries";
import { GameVersionModel, UpdateStateModel } from "./models/game.model";

/** Key of the one state record of the update job. */
export const UPDATE_STATE_KEY = "updater";

/**
 * The live game version with the update job's last store check, for
 * GET /api/status. Undefined while no version is live.
 */
export async function liveStatus(): Promise<StatusInfo | undefined> {
	const gameVersion = await latestVersion();
	if (!gameVersion) {
		return;
	}
	const [version, state] = await Promise.all([
		GameVersionModel.findOne({ gameVersion }).lean(),
		UpdateStateModel.findOne({ key: UPDATE_STATE_KEY }).lean(),
	]);
	if (!version) {
		return;
	}
	return {
		checkedAt: state?.checkedAt
			? new Date(state.checkedAt).toISOString()
			: null,
		contentVersion: version.contentVersion,
		gameVersion,
		storeVersion: state?.storeVersion ?? undefined,
		updatedAt: new Date(version.importedAt).toISOString(),
		waitingFor: state?.waitingFor ?? undefined,
	};
}
