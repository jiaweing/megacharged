import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ENV, initVarlockEnv } from "varlock/env";

import { authConfig } from "../src/auth-config";
import { AUTH_ENV } from "./auth-fixtures";

/* The settings the server reads from its environment: the web origins come to it apart. */
const { CORS_ORIGIN: _fromTheOriginList, ...FROM_ENV } = AUTH_ENV;
const VALUES = { ...FROM_ENV, DATABASE_URL: "mongodb://db.example/test" };

/**
 * An environment like the real one: it answers a read of a name and lists no
 * names, so a spread of it is empty.
 */
const envLikeTheRealOne = (values: Record<string, string | undefined>) =>
	new Proxy({}, { get: (_target, name) => values[String(name)] }) as Parameters<
		typeof authConfig
	>[0];

/*
 * The real environment object, loaded with the example values the way the
 * server's start loads the real ones. The load also writes them to
 * process.env, which is put back after this file.
 */
const LOADED = "__VARLOCK_ENV";
const before = new Map<string, string | undefined>();

beforeAll(() => {
	for (const name of [LOADED, ...Object.keys(VALUES)]) {
		before.set(name, process.env[name]);
	}
	process.env[LOADED] = JSON.stringify({
		config: Object.fromEntries(
			Object.entries(VALUES).map(([name, value]) => [
				name,
				{ isSensitive: true, value },
			])
		),
		settings: {},
	});
	initVarlockEnv();
});

afterAll(() => {
	for (const [name, value] of before) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
	// The environment object follows process.env: what was loaded before this
	// file is loaded again, and when nothing was, the example values go out.
	const loadedBefore = before.get(LOADED);
	process.env[LOADED] =
		loadedBefore ?? JSON.stringify({ config: {}, settings: {} });
	initVarlockEnv();
	if (loadedBefore === undefined) {
		delete process.env[LOADED];
	}
});

/* The server reads the same object through its own typed name for it. */
const realEnv = ENV as unknown as Parameters<typeof authConfig>[0];

describe("the auth settings from the environment", () => {
	test("the real environment object answers a read of a name and lists no names, so a spread of it is empty", () => {
		expect(realEnv.POLAR_ACCESS_TOKEN).toBe(VALUES.POLAR_ACCESS_TOKEN);
		expect(realEnv.CLIENT_IP_HEADER).toBe(VALUES.CLIENT_IP_HEADER);
		expect(Object.keys({ ...realEnv })).toEqual([]);
	});

	test("read by name, every setting comes out of the real environment object", () => {
		const config = authConfig(realEnv, "https://mocodb.example");
		expect(config.POLAR_ACCESS_TOKEN).toBe(VALUES.POLAR_ACCESS_TOKEN);
		expect(config.POLAR_SUCCESS_URL).toBe(VALUES.POLAR_SUCCESS_URL);
		expect(config.BETTER_AUTH_SECRET).toBe(VALUES.BETTER_AUTH_SECRET);
		expect(config.BETTER_AUTH_URL).toBe(VALUES.BETTER_AUTH_URL);
		expect(config.CLIENT_IP_HEADER).toBe(VALUES.CLIENT_IP_HEADER);
	});

	test("a spread of the environment object copies nothing", () => {
		expect(Object.keys({ ...envLikeTheRealOne(VALUES) })).toEqual([]);
	});

	test("every setting auth needs is read by name", () => {
		expect(
			authConfig(envLikeTheRealOne(VALUES), "https://mocodb.example")
		).toEqual({
			BETTER_AUTH_SECRET: VALUES.BETTER_AUTH_SECRET,
			BETTER_AUTH_URL: VALUES.BETTER_AUTH_URL,
			CLIENT_IP_HEADER: VALUES.CLIENT_IP_HEADER,
			CORS_ORIGIN: "https://mocodb.example",
			POLAR_ACCESS_TOKEN: VALUES.POLAR_ACCESS_TOKEN,
			POLAR_SUCCESS_URL: VALUES.POLAR_SUCCESS_URL,
		});
	});

	test("the first web origin is the auth origin, not the list from the environment", () => {
		const config = authConfig(
			envLikeTheRealOne({
				...VALUES,
				CORS_ORIGIN: "https://a.example,https://b.example",
			}),
			"https://a.example"
		);
		expect(config.CORS_ORIGIN).toBe("https://a.example");
	});

	test("CLIENT_IP_HEADER stays unset when the deployment names none", () => {
		const { CLIENT_IP_HEADER: _unset, ...withoutHeader } = VALUES;
		expect(
			authConfig(envLikeTheRealOne(withoutHeader), "https://mocodb.example")
				.CLIENT_IP_HEADER
		).toBeUndefined();
	});
});
