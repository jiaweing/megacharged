import { describe, expect, test } from "bun:test";
import { ENV } from "varlock/env";

import { authConfig } from "../src/auth-config";

/* Example values, not real settings. */
const VALUES = {
	BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
	BETTER_AUTH_URL: "https://mocodb.example",
	CLIENT_IP_HEADER: "x-test-client-ip",
	DATABASE_URL: "mongodb://db.example/test",
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SUCCESS_URL: "https://mocodb.example/success",
} as const;

/**
 * An environment like the real one: it answers a read of a name and lists no
 * names, so a spread of it is empty.
 */
const envLikeTheRealOne = (values: Record<string, string | undefined>) =>
	new Proxy({}, { get: (_target, name) => values[String(name)] }) as Parameters<
		typeof authConfig
	>[0];

describe("the auth settings from the environment", () => {
	test("the real environment object lists no names, so a spread of it is empty", () => {
		expect(Object.keys({ ...ENV })).toEqual([]);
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
