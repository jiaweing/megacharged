import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type {
	EntityDetail,
	EntitySummary,
	SearchResult,
	SitemapEntry,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import {
	type CompactEntity,
	type CompactSceneData,
	expandEntity,
} from "@mocodb/game-data/compact";
import type { AreaData, CreatureData } from "@mocodb/game-data/entity";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import {
	HIDDEN_WORD,
	NEW_VERSION,
	OLD_VERSION,
	RELEASED_MAP_PNG,
	seedGameFixtures,
} from "./game-fixtures";

/*
 * The release gate, proven per endpoint: the database holds released and
 * unreleased records side by side, and no response may show an unreleased one,
 * a reference to one, or its map image.
 */

const OK = 200;
const NOT_FOUND = 404;
const HIDDEN = new RegExp(HIDDEN_WORD, "i");

const app = new Hono().route("/api", createGameRoutes());
/* Undefined when MongoDB could not be reached; beforeAll then reports why. */
let database: TestDatabase | undefined;

const get = (path: string): Promise<Response> =>
	Promise.resolve(app.request(`/api${path}`));

const getJson = async <T>(path: string): Promise<T> => {
	const response = await get(path);
	expect(response.status).toBe(OK);
	return (await response.json()) as T;
};

const keysOf = (items: { key: string }[]): string[] =>
	items.map((item) => item.key).sort();

beforeAll(async () => {
	database = await connectTestDatabase("routes");
	await seedGameFixtures();
});

afterAll(async () => {
	await database?.close();
});

describe("GET /versions", () => {
	test("counts only released records", async () => {
		const body = await getJson<{ latest: string; versions: VersionInfo[] }>(
			"/versions"
		);
		expect(body.latest).toBe(NEW_VERSION);
		expect(body.versions.map((version) => version.gameVersion)).toEqual([
			NEW_VERSION,
			OLD_VERSION,
		]);
		expect(body.versions[0]?.counts).toEqual({
			area: 1,
			gadget: 1,
			monster: 1,
			weapon: 1,
		});
		expect(body.versions[1]?.counts).toEqual({
			area: 1,
			monster: 1,
			passive: 1,
			upgradeCore: 1,
			weapon: 1,
		});
	});

	test("gives each version its changes against the version before", async () => {
		const { versions } = await getJson<{ versions: VersionInfo[] }>(
			"/versions"
		);
		expect(versions[0]?.previousVersion).toBe(OLD_VERSION);
		expect(versions[0]?.changes).toEqual({ added: 1, changed: 1, removed: 2 });
		expect(versions[1]?.previousVersion).toBeUndefined();
		expect(versions[1]?.changes).toBeUndefined();
	});
});

describe("GET /entities/:kind", () => {
	test("lists released records only", async () => {
		const areas = await getJson<{ items: EntitySummary[] }>("/entities/area");
		expect(keysOf(areas.items)).toEqual(["open_meadow"]);
		const weapons = await getJson<{ items: EntitySummary[] }>(
			"/entities/weapon"
		);
		expect(keysOf(weapons.items)).toEqual(["plain_blade"]);
	});

	test("is empty for a kind with only unreleased records", async () => {
		for (const kind of ["boss", "campaign", "upgradeCore"]) {
			// biome-ignore lint/performance/noAwaitInLoops: three sequential requests keep the failing kind obvious
			const body = await getJson<{ items: EntitySummary[] }>(
				`/entities/${kind}`
			);
			expect(body.items).toEqual([]);
		}
	});

	test("applies the gate to an older version too", async () => {
		const gadgets = await getJson<{ items: EntitySummary[] }>(
			`/entities/gadget?version=${OLD_VERSION}`
		);
		expect(gadgets.items).toEqual([]);
	});

	test("rejects an unknown kind", async () => {
		expect((await get("/entities/nonsense")).status).toBe(NOT_FOUND);
	});
});

describe("GET /entities/:kind/:slug", () => {
	test("answers 404 for unreleased records", async () => {
		const paths = [
			`/entities/area/${HIDDEN_WORD}-vault`,
			`/entities/boss/${HIDDEN_WORD}-warden`,
			`/entities/campaign/${HIDDEN_WORD}-campaign`,
			`/entities/weapon/${HIDDEN_WORD}-cannon`,
			`/entities/upgradeCore/${HIDDEN_WORD}-faded-ring`,
			`/entities/gadget/${HIDDEN_WORD}-gadget?version=${OLD_VERSION}`,
			`/entities/upgradeCore/${HIDDEN_WORD}-faded-ring/history`,
			`/entities/boss/${HIDDEN_WORD}-warden/history`,
			`/entities/gadget/${HIDDEN_WORD}-gadget/history`,
		];
		const statuses = await Promise.all(
			paths.map(async (path) => (await get(path)).status)
		);
		expect(statuses).toEqual(paths.map(() => NOT_FOUND));
	});

	test("strips unreleased references from a released area", async () => {
		const { entity } = await getJson<{ entity: EntityDetail }>(
			"/entities/area/open-meadow"
		);
		const data = entity.data as AreaData;
		expect(entity.refs.map((item) => item.key)).toEqual(["meadow_grub"]);
		expect(data.campaign).toBeUndefined();
		expect(
			data.map?.markers.map((marker) => [marker.id, marker.unplaced])
		).toEqual([
			["z0", undefined],
			["z2", true],
		]);
		expect(Object.keys(entity.linked)).toEqual(["monster:meadow_grub"]);
		expect(entity.mapImageUrl).toBe("/api/maps/area/open-meadow.png");
		expect(entity).not.toHaveProperty("released");
		expect(entity).not.toHaveProperty("contentHash");
		expect(entity).not.toHaveProperty("searchText");
	});

	test("gives an area in its compact form only when asked", async () => {
		const path = "/entities/area/open-meadow";
		const [full, compact] = await Promise.all([
			getJson<{ entity: EntityDetail }>(path),
			getJson<{ entity: CompactEntity }>(`${path}?form=compact`),
		]);
		const { map } = compact.entity.data as CompactSceneData;
		expect(map.statSheets).toEqual([[]]);
		expect(map.markers.map(({ id, sheet }) => [id, sheet])).toEqual([
			["z0", 0],
			["z2", 0],
		]);
		expect((full.entity.data as AreaData).map).not.toHaveProperty("statSheets");
		expect(expandEntity(compact.entity)).toEqual(full.entity);
	});

	test("strips spawn sites on unreleased areas from a released monster", async () => {
		const { entity } = await getJson<{ entity: EntityDetail }>(
			"/entities/monster/meadow-grub"
		);
		const data = entity.data as CreatureData;
		expect(data.spawns.map((spawn) => spawn.area.key)).toEqual(["open_meadow"]);
		expect(entity.refs.map((item) => item.key)).toEqual(["open_meadow"]);
	});
});

describe("GET /search", () => {
	test("never finds unreleased records", async () => {
		for (const query of [HIDDEN_WORD, "vault", "warden", "cannon", "ring"]) {
			// biome-ignore lint/performance/noAwaitInLoops: sequential requests keep the failing query obvious
			const body = await getJson<{ results: SearchResult[] }>(
				`/search?q=${query}`
			);
			expect(body.results).toEqual([]);
		}
	});

	test("finds released records", async () => {
		const body = await getJson<{ results: SearchResult[] }>("/search?q=meadow");
		expect(keysOf(body.results)).toEqual(["meadow_grub", "open_meadow"]);
	});

	test("scores each result, the name that starts with the query best", async () => {
		const body = await getJson<{ results: SearchResult[] }>("/search?q=meadow");
		expect(body.results.map((result) => [result.key, result.match])).toEqual([
			["meadow_grub", 1000],
			["open_meadow", 2000],
		]);
	});

	test("finds a name typed with a letter off, after the exact ones", async () => {
		const typo = await getJson<{ results: SearchResult[] }>("/search?q=medow");
		expect(keysOf(typo.results)).toEqual(["meadow_grub", "open_meadow"]);
		const grub = await getJson<{ results: SearchResult[] }>("/search?q=grub");
		expect(grub.results[0]?.key).toBe("meadow_grub");
	});

	test("keeps short queries to names and nonsense empty", async () => {
		const short = await getJson<{ results: SearchResult[] }>("/search?q=me");
		expect(keysOf(short.results)).toEqual(["meadow_grub", "open_meadow"]);
		const nonsense = await getJson<{ results: SearchResult[] }>(
			"/search?q=zzqx"
		);
		expect(nonsense.results).toEqual([]);
	});
});

describe("GET /diff/:version", () => {
	test("compares released records only", async () => {
		const { diff } = await getJson<{ diff: VersionDiff }>(
			`/diff/${NEW_VERSION}`
		);
		expect(diff.previousVersion).toBe(OLD_VERSION);
		expect(keysOf(diff.added)).toEqual(["late_gadget"]);
		expect(keysOf(diff.changed)).toEqual(["plain_blade"]);
		expect(keysOf(diff.removed)).toEqual(["faded_ring", "old_charm"]);
	});

	test("lists the field changes of a changed record", async () => {
		const { diff } = await getJson<{ diff: VersionDiff }>(
			`/diff/${NEW_VERSION}`
		);
		expect(diff.changed[0]?.fields).toEqual([
			{ after: 12, before: 10, path: "stats.Damage" },
		]);
		expect(diff.changed[0]?.moreFields).toBe(0);
		expect(diff.added[0]?.fields).toBeUndefined();
		expect(
			diff.removed.map((change) => [change.name, change.slug]).sort()
		).toEqual([
			["Faded Ring", "faded-ring"],
			["Old Charm", "old-charm"],
		]);
	});

	test("has no changes for the first version", async () => {
		const { diff } = await getJson<{ diff: VersionDiff }>(
			`/diff/${OLD_VERSION}`
		);
		expect(diff.previousVersion).toBeUndefined();
		expect([diff.added, diff.changed, diff.removed]).toEqual([[], [], []]);
	});

	test("answers 404 for an unknown version", async () => {
		expect((await get("/diff/9.9.9")).status).toBe(NOT_FOUND);
	});
});

describe("GET /sitemap", () => {
	test("lists released records of the latest version only", async () => {
		const body = await getJson<{ entries: SitemapEntry[] }>("/sitemap");
		expect(
			body.entries.map((entry) => `${entry.kind}/${entry.slug}`).sort()
		).toEqual([
			"area/open-meadow",
			"gadget/late-gadget",
			"monster/meadow-grub",
			"weapon/plain-blade",
		]);
	});
});

describe("GET /maps/:kind/:file", () => {
	test("serves the map image of a released area", async () => {
		const response = await get("/maps/area/open-meadow.png");
		expect(response.status).toBe(OK);
		expect(response.headers.get("Content-Type")).toBe("image/png");
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(
			RELEASED_MAP_PNG
		);
	});

	test("answers 404 for the map image of an unreleased area", async () => {
		const paths = [
			`/maps/area/${HIDDEN_WORD}-vault.png`,
			`/maps/boss/${HIDDEN_WORD}-warden.png`,
			"/maps/area/open-meadow",
			"/maps/nonsense/open-meadow.png",
		];
		const statuses = await Promise.all(
			paths.map(async (path) => (await get(path)).status)
		);
		expect(statuses).toEqual(paths.map(() => NOT_FOUND));
	});
});

describe("every endpoint", () => {
	test("never mentions an unreleased record in its body", async () => {
		const paths = [
			"/versions",
			"/entities/area",
			"/entities/monster",
			"/entities/weapon",
			"/entities/gadget",
			`/entities/gadget?version=${OLD_VERSION}`,
			"/entities/area/open-meadow",
			"/entities/area/open-meadow?form=compact",
			`/entities/area/open-meadow?version=${OLD_VERSION}`,
			"/entities/monster/meadow-grub",
			"/entities/passive/old-charm",
			"/entities/upgradeCore/faded-ring",
			"/entities/upgradeCore/faded-ring/history",
			"/entities/weapon/plain-blade/history",
			"/entities/area/open-meadow/history",
			"/entities/gadget/late-gadget/history",
			`/entities/area/${HIDDEN_WORD}-vault`,
			`/search?q=${HIDDEN_WORD}`,
			"/search?q=meadow",
			"/search?q=e",
			`/diff/${NEW_VERSION}`,
			`/diff/${NEW_VERSION}?form=compact`,
			`/diff/${OLD_VERSION}`,
			"/sitemap",
		];
		const bodies = await Promise.all(
			paths.map(async (path) => (await get(path)).text())
		);
		for (const [index, body] of bodies.entries()) {
			const leak = HIDDEN.test(body.replaceAll(`"query":"${HIDDEN_WORD}"`, ""));
			expect(`${paths[index]} leaks: ${leak}`).toBe(
				`${paths[index]} leaks: false`
			);
		}
	});
});
