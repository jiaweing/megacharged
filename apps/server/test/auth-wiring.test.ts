import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { authOptions } from "@mocodb/auth";
import {
	advancedOptions,
	rateLimitOptions,
	sessionOptions,
} from "@mocodb/auth/advanced";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * The settings createAuth starts better-auth with, run on a store in memory:
 * the cookie and visitor address settings, the limiter, the public address and
 * the web origins really reach better-auth, and a new account is made without
 * a call to the billing service.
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
const OK = 200;
const SERVER_ERROR = 500;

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

/* The billing service is down for this file, and every call to it is counted. */
const realFetch = globalThis.fetch;
const billingCalls: string[] = [];

beforeAll(() => {
	globalThis.fetch = ((
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1]
	) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.hostname.endsWith("polar.sh")) {
			billingCalls.push(url.pathname);
			return Promise.resolve(
				Response.json({ detail: "down" }, { status: SERVER_ERROR })
			);
		}
		return realFetch(input, init);
	}) as typeof fetch;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("what auth is started with", () => {
	test("the cookie and visitor address settings and the limiter", () => {
		expect(auth.options.advanced).toEqual(advancedOptions(ENV));
		expect(auth.options.advanced.ipAddress.ipAddressHeaders).toEqual([
			ENV.CLIENT_IP_HEADER,
		]);
		expect(auth.options.rateLimit).toEqual(rateLimitOptions(ENV));
	});

	test("a session read never writes: renewal waits for the browser's own call", () => {
		expect(auth.options.session).toEqual(sessionOptions());
		expect(auth.options.session.deferSessionRefresh).toBe(true);
	});

	test("the public address, the secret and every web origin", () => {
		expect(auth.options.baseURL).toBe(ENV.BETTER_AUTH_URL);
		expect(auth.options.secret).toBe(ENV.BETTER_AUTH_SECRET);
		expect(auth.options.trustedOrigins).toContain(ENV.CORS_ORIGIN);
		expect(auth.options.trustedOrigins).toContain(OTHER_ORIGIN);
	});

	test("a new account is made while the billing service is down, without a call to it", async () => {
		const response = await auth.handler(
			new Request(`${ENV.BETTER_AUTH_URL}/api/auth/sign-up/email`, {
				body: JSON.stringify({
					email: "wiring@example.test",
					name: "Wiring Test",
					password: "a-long-test-password",
				}),
				headers: {
					"content-type": "application/json",
					origin: ENV.CORS_ORIGIN,
				},
				method: "POST",
			})
		);
		expect(response.status).toBe(OK);
		expect(
			response.headers
				.getSetCookie()
				.some((cookie) => cookie.includes("session_token="))
		).toBe(true);
		expect(billingCalls).toEqual([]);
	});
});
