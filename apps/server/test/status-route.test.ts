import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameVersionModel,
	UpdateStateModel,
} from "@mocodb/db/models/game.model";
import { UPDATE_STATE_KEY } from "@mocodb/db/status-queries";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { StatusInfo } from "@mocodb/game-data/api";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { NEW_VERSION, seedGameFixtures } from "./game-fixtures";

/* GET /api/status: the live version and the update job's last check. */

/* No memo here: each test changes the database and reads the change. */
const app = new Hono().route("/api", createGameRoutes({ statusMemoMs: 0 }));
let database: TestDatabase | undefined;

const status = async (): Promise<{ body: StatusInfo; response: Response }> => {
	const response = await app.request("/api/status");
	return { body: (await response.json()) as StatusInfo, response };
};

beforeAll(async () => {
	database = await connectTestDatabase("status");
});

afterAll(async () => {
	await database?.close();
});

test("answers 404 while no version is live", async () => {
	const response = await app.request("/api/status");
	expect(response.status).toBe(404);
});

test("shows the live version before the job's first check", async () => {
	await seedGameFixtures();
	const { body, response } = await status();
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
	expect(body).toEqual({
		checkedAt: null,
		contentVersion: `${NEW_VERSION}.1`,
		gameVersion: NEW_VERSION,
		updatedAt: "2026-01-01T00:00:00.000Z",
	});
});

test("adds the last check, the store version and the version waited for", async () => {
	await UpdateStateModel.create({
		checkedAt: new Date("2026-12-05T06:00:00Z"),
		key: UPDATE_STATE_KEY,
		storeVersion: "1.3.0",
		waitingFor: "1.3.0",
	});
	const { body } = await status();
	expect(body).toEqual({
		checkedAt: "2026-12-05T06:00:00.000Z",
		contentVersion: `${NEW_VERSION}.1`,
		gameVersion: NEW_VERSION,
		storeVersion: "1.3.0",
		updatedAt: "2026-01-01T00:00:00.000Z",
		waitingFor: "1.3.0",
	});
});

test("ignores a newer version that is not live yet", async () => {
	await GameVersionModel.create({
		contentVersion: "1.3.0.1",
		counts: {},
		gameVersion: "1.3.0",
		importedAt: new Date(),
		live: false,
		releasedCounts: {},
	});
	const { body } = await status();
	expect(body.gameVersion).toBe(NEW_VERSION);
});

test("remembers the status for 5 minutes in the process", async () => {
	let clock = 0;
	const memoApp = new Hono().route(
		"/api",
		createGameRoutes({ now: () => clock })
	);
	const read = async () =>
		((await (await memoApp.request("/api/status")).json()) as StatusInfo)
			.storeVersion;
	expect(await read()).toBe("1.3.0");
	await UpdateStateModel.updateOne(
		{ key: UPDATE_STATE_KEY },
		{ $set: { storeVersion: "1.4.0" } }
	);
	clock = 5 * 60 * 1000 - 1;
	expect(await read()).toBe("1.3.0");
	clock = 5 * 60 * 1000;
	expect(await read()).toBe("1.4.0");
});
