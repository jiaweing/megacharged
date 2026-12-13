/**
 * Property tests (tear) of record slugs, the last part of a record's address
 * (/db/rift/swamp-sovereignty). Random records of two versions, with names
 * that collide, records added, dropped, released and hidden between them,
 * and the game's tables in any order. A failure prints a
 * `PBT_REPLAY=tpbt1_…` line that reruns it.
 */

import { expect } from "bun:test";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/bun";
import { lineageId } from "@mocodb/game-data/kinds";

import { assignSlugs, type KeptSlug } from "../src/import/build";
import { type DraftEntity, draftEntity } from "../src/import/entity-factory";

interface Row {
	key: string;
	kind: "rift" | "weapon";
	name: string;
	released: boolean;
}

type Edit = "same" | "drop" | "release" | "hide";

const row = gen.record({
	key: gen.constantFrom("A", "B", "C", "D", "E", "F"),
	kind: gen.constantFrom("rift" as const, "weapon" as const),
	name: gen.constantFrom("Swamp", "Swamp 2", "Tomb", "Ice Fishing"),
	released: gen.bool(),
});
/** One version's records: one per kind and key. */
const version = gen.array(row, { maxLength: 10 }).map((rows) => {
	const seen = new Set<string>();
	return rows.filter((item) => {
		const id = `${item.kind}:${item.key}`;
		if (seen.has(id)) {
			return false;
		}
		seen.add(id);
		return true;
	});
});
const edits = gen.array(
	gen.constantFrom<Edit>("same", "same", "drop", "release", "hide"),
	{
		maxLength: 10,
		minLength: 10,
	}
);
/** Sort weights that put a list in some order. */
const order = gen.array(gen.int({ max: 99, min: 0 }), {
	maxLength: 12,
	minLength: 12,
});

const drafts = (rows: readonly Row[]): DraftEntity[] =>
	rows.map((item) =>
		draftEntity({
			data: { areas: [] },
			gameVersion: "1.0.0",
			key: item.key,
			kind: item.kind,
			name: item.name,
			release: { released: item.released, rule: "fixture" },
		})
	);

const shuffled = <T>(list: readonly T[], weights: readonly number[]): T[] =>
	list
		.map((item, index) => ({ index, item, weight: weights[index] ?? 0 }))
		.sort((a, b) => a.weight - b.weight || b.index - a.index)
		.map(({ item }) => item);

const slugsOf = (entities: readonly DraftEntity[]): Record<string, string> =>
	Object.fromEntries(
		entities
			.map((entity) => [`${entity.kind}:${entity.key}`, entity.slug])
			.sort()
	);

const keptFrom = (entities: readonly DraftEntity[]): Map<string, KeptSlug> =>
	new Map(
		entities.map((entity) => [
			lineageId(entity),
			{ kind: entity.kind, released: entity.released, slug: entity.slug },
		])
	);

/** The next version: the same records edited, plus new ones. */
const nextVersion = (
	before: readonly Row[],
	edit: readonly Edit[],
	added: readonly Row[]
): Row[] => {
	const next: Row[] = [];
	before.forEach((item, index) => {
		const change = edit[index] ?? "same";
		if (change !== "drop") {
			next.push({
				...item,
				released: change === "same" ? item.released : change === "release",
			});
		}
	});
	const ids = new Set(next.map((item) => `${item.kind}:${item.key}`));
	return [
		...next,
		...added.filter((item) => !ids.has(`${item.kind}:${item.key}`)),
	];
};

propTest(
	"slugs: one record per slug and kind, whatever the order of the tables",
	property(version, order, (rows, weights) => {
		const first = drafts(rows);
		assignSlugs(first);
		const again = drafts(shuffled(rows, weights));
		assignSlugs(again);
		expect(slugsOf(again)).toEqual(slugsOf(first));
		for (const kind of ["rift", "weapon"]) {
			const slugs = first
				.filter((entity) => entity.kind === kind)
				.map((entity) => entity.slug);
			expect(new Set(slugs).size).toEqual(slugs.length);
		}
	})
		/*
		 * Found by tear: two rifts named Tomb swapped tomb and tomb-2 when the
		 * table listed them the other way round.
		 * tpbt1_VFBCVAEA2HRvb__kpTwjAQIAAAYAAAIAAgQAAQIAAQIAAQYAAAIAAgQAAQIAAAIAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAGgAACwEACwIABQQBBAMBAQMCAQMDAQIFBQQGBAMGAQMHAQMIAQALGAELGAILAgINAgIPAgIRAgITAgIVAgIXAgIZAgIbAgIdAgIfAgIhAjKxd7Y
		 */
		.example([
			[
				{ key: "A", kind: "rift", name: "Tomb", released: true },
				{ key: "B", kind: "rift", name: "Tomb", released: true },
			],
			[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
		])
);

propTest(
	"slugs: a record that stays released keeps its address in the next version",
	property(version, edits, version, order, (before, edit, added, weights) => {
		const old = drafts(before);
		assignSlugs(old);
		const rows = nextVersion(before, edit, added);
		const next = drafts(shuffled(rows, weights));
		assignSlugs(next, keptFrom(old));
		const oldSlugs = slugsOf(old);
		const nextSlugs = slugsOf(next);
		for (const entity of next) {
			const id = `${entity.kind}:${entity.key}`;
			const was = old.find((item) => `${item.kind}:${item.key}` === id);
			if (was?.released && entity.released) {
				expect(`${id} at ${nextSlugs[id]}`).toEqual(`${id} at ${oldSlugs[id]}`);
			}
		}
		for (const kind of ["rift", "weapon"]) {
			const slugs = next
				.filter((entity) => entity.kind === kind)
				.map((entity) => entity.slug);
			expect(new Set(slugs).size).toEqual(slugs.length);
		}
	})
		/*
		 * Found by tear: a new rift named Swamp 2, listed before the old one,
		 * took its address, so links to the old rift opened the new one.
		 * tpbt1_VFBCVAEA3vmoUGROLpU4AQIAAAYAAAIAAQQAAQIAAAIAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAAEAAAUAAQIAAQYAAAIAAQQAAQIAAAIAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAAAEAAGQAMgAABgEABgIABQQBBAMBAQMCAQMDAQAGFAEGFAIGAgMHAQIIAgMJAQIKAgMLAQIMAgMNAQIOAgMPAQIQAgMRAQISAgMTAQIUAgMVAQIWAgMXAQIYAgMZAQAaBgEaBgIaBQQbBAMbAQMcAQMdAQAgGAEgGAIgAgIiAgIkAgImAgIoAgIqAgIsAgIuAgIwAgIyAgI0AgI2Ag3sIvI
		 */
		.example([
			[{ key: "A", kind: "rift", name: "Swamp 2", released: true }],
			[
				"same",
				"same",
				"same",
				"same",
				"same",
				"same",
				"same",
				"same",
				"same",
				"same",
			],
			[{ key: "B", kind: "rift", name: "Swamp 2", released: true }],
			[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
		])
);
