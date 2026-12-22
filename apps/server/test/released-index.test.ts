import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	releasedIndex,
	rememberReleasedIndexes,
} from "@mocodb/db/game-queries";
import { GameEntityModel } from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";

import { shown } from "./game-fixtures";

/*
 * The index that names the records of a page: read again on every call until
 * the server asks to remember it. Made-up records, nothing from the game.
 */

const VERSION = "9.0.0";
const TTL_MS = 1000;
let database: TestDatabase | undefined;

const names = async () =>
	[...(await releasedIndex(VERSION)).values()].map(({ name }) => name).sort();
const add = (key: string, name: string) =>
	GameEntityModel.insertMany([shown(VERSION, "monster", key, name)]);

beforeAll(async () => {
	database = await connectTestDatabase("released-index");
	await GameEntityModel.init();
	await add("moss_mole", "Moss Mole");
});

afterAll(async () => {
	rememberReleasedIndexes(0);
	await database?.close();
});

test("an import sees what it just wrote; the server remembers for a while", async () => {
	expect(await names()).toEqual(["Moss Mole"]);
	await add("fern_fox", "Fern Fox");
	expect(await names()).toEqual(["Fern Fox", "Moss Mole"]);

	let clock = 0;
	rememberReleasedIndexes(TTL_MS, () => clock);
	const first = releasedIndex(VERSION);
	expect(releasedIndex(VERSION)).toBe(first);
	await first;
	await add("reed_ray", "Reed Ray");
	clock = TTL_MS - 1;
	expect(await names()).toEqual(["Fern Fox", "Moss Mole"]);
	clock = TTL_MS;
	expect(await names()).toEqual(["Fern Fox", "Moss Mole", "Reed Ray"]);
});
