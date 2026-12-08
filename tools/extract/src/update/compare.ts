import { createHash } from "node:crypto";

import { lineageId } from "@mocodb/game-data/kinds";
import type { NewlyVisible, UpdateDiffCounts } from "@mocodb/game-data/update";

import { canonical, type DraftEntity, refKey } from "../import/entity-factory";
import type { PreparedImport } from "../import/pipeline";
import type { LiveRecord } from "./live";

/**
 * How a build differs from the live version, and the content hash that
 * decides "identical, nothing written".
 */

export interface LiveComparison {
	diff: UpdateDiffCounts;
	newlyVisible: NewlyVisible[];
}

/**
 * Released records added, changed (content hash) and removed against the
 * live version, and every record that becomes visible for the first time.
 */
export function compareWithLive(
	entities: DraftEntity[],
	live: Map<string, LiveRecord> | undefined
): LiveComparison {
	const shown = new Set<string>();
	const diff: UpdateDiffCounts = { added: 0, changed: 0, removed: 0 };
	const newlyVisible: NewlyVisible[] = [];
	for (const entity of entities) {
		if (!entity.released) {
			continue;
		}
		const id = lineageId(entity);
		shown.add(id);
		const before = live?.get(id);
		if (before?.released) {
			diff.changed += before.contentHash === entity.contentHash ? 0 : 1;
			continue;
		}
		diff.added += 1;
		newlyVisible.push({
			kind: entity.kind,
			name: entity.variant ? `${entity.name} (${entity.variant})` : entity.name,
			slug: entity.slug,
		});
	}
	for (const [id, record] of live ?? []) {
		if (record.released && !shown.has(id)) {
			diff.removed += 1;
		}
	}
	newlyVisible.sort(
		(a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)
	);
	return { diff, newlyVisible };
}

const ART_MANIFEST_PARTS = ["gameVersion", "maps", "sprites"] as const;

/**
 * SHA-256 over the built records (sorted by key), the map images, the UI art
 * and the art manifest's pictures. Equal hashes mean an import would write
 * nothing new.
 */
export function importHash(prepared: PreparedImport): string {
	const hash = createHash("sha256");
	const add = (value: unknown) => {
		hash.update(JSON.stringify(canonical(value)));
		hash.update("\n");
	};
	const entities = [...prepared.build.entities].sort((a, b) =>
		refKey(a).localeCompare(refKey(b))
	);
	for (const entity of entities) {
		add(entity);
	}
	for (const [scene, png] of [...prepared.build.images].sort(([a], [b]) =>
		a.localeCompare(b)
	)) {
		add([scene, createHash("sha256").update(png).digest("hex")]);
	}
	add(prepared.ui);
	add(
		prepared.art
			? Object.fromEntries(
					ART_MANIFEST_PARTS.map((part) => [part, prepared.art?.[part]])
				)
			: null
	);
	add(prepared.contentVersion);
	return hash.digest("hex");
}
