import { describe, expect, test } from "bun:test";
import { authOptions } from "@mocodb/auth";
import { advancedOptions, rateLimitOptions } from "@mocodb/auth/advanced";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * The settings createAuth starts better-auth with, run on a store in memory:
 * the cookie and visitor address settings, the limiter, the public address and
 * the web origins really reach better-auth.
 */

/* Example values, not real settings. */
const ENV = {
	BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
	BETTER_AUTH_URL: "https://mocodb.example",
	CLIENT_IP_HEADER: "x-test-client-ip",
	CORS_ORIGIN: "https://mocodb.example",
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SUCCESS_URL: "https://mocodb.example/success",
};
const OTHER_ORIGIN = "https://other.example";

const auth = betterAuth(
	authOptions(
		ENV,
		memoryAdapter({
			account: [],
			rateLimit: [],
			session: [],
			user: [],
			verification: [],
		}),
		[OTHER_ORIGIN]
	)
);

describe("what auth is started with", () => {
	test("the cookie and visitor address settings and the limiter", () => {
		expect(auth.options.advanced).toEqual(advancedOptions(ENV));
		expect(auth.options.advanced.ipAddress.ipAddressHeaders).toEqual([
			ENV.CLIENT_IP_HEADER,
		]);
		expect(auth.options.rateLimit).toEqual(rateLimitOptions(ENV));
	});

	test("the public address, the secret and every web origin", () => {
		expect(auth.options.baseURL).toBe(ENV.BETTER_AUTH_URL);
		expect(auth.options.secret).toBe(ENV.BETTER_AUTH_SECRET);
		expect(auth.options.trustedOrigins).toContain(ENV.CORS_ORIGIN);
		expect(auth.options.trustedOrigins).toContain(OTHER_ORIGIN);
	});
});
