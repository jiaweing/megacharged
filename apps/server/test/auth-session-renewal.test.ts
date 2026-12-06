import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { authOptions } from "@mocodb/auth";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * The daily renewal of a session, on the settings the auth server starts with
 * and a store in memory. A read never renews, whoever makes it: a renewal done
 * for a server component's read would set a cookie the browser never gets.
 * Only the renewal call of the browser's auth client renews. That a renewal
 * call from a foreign origin is refused is checked on a server in production
 * mode: under test better-auth switches its origin check off.
 */

/* Example values, not real settings. */
const ENV = {
	BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
	BETTER_AUTH_URL: "https://mocodb.example",
	CORS_ORIGIN: "https://mocodb.example",
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SUCCESS_URL: "https://mocodb.example/success",
};
const OK = 200;
const DAY_MS = 86_400_000;
/* Two days into a week's session: past the one day after which it is renewed. */
const DAYS_LEFT_WHEN_DUE = 5;

/* The adapter swaps the lists of the store as it writes, so the store is kept, not a list. */
const store = {
	account: [],
	rateLimit: [],
	session: [] as { expiresAt: Date }[],
	user: [],
	verification: [],
};
const auth = betterAuth(authOptions(ENV, memoryAdapter(store)));

/* The billing service is down for this file; no call leaves the test. */
const realFetch = globalThis.fetch;

beforeAll(() => {
	globalThis.fetch = ((
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1]
	) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		return url.hostname.endsWith("polar.sh")
			? Promise.resolve(Response.json({ detail: "down" }, { status: 500 }))
			: realFetch(input, init);
	}) as typeof fetch;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

const call = (path: string, init: RequestInit = {}): Promise<Response> =>
	auth.handler(new Request(`${ENV.BETTER_AUTH_URL}/api/auth${path}`, init));

const sessionCookieOf = (response: Response): string | undefined =>
	response.headers
		.getSetCookie()
		.find((cookie) => cookie.includes("session_token="));

/** A new account's session cookie, as the browser sends it back. */
const signUp = async (email: string): Promise<string> => {
	const response = await call("/sign-up/email", {
		body: JSON.stringify({
			email,
			name: "Renewal Test",
			password: "a-long-test-password",
		}),
		headers: { "content-type": "application/json", origin: ENV.CORS_ORIGIN },
		method: "POST",
	});
	return sessionCookieOf(response)?.split(";")[0] ?? "";
};

/** Makes the one stored session due for renewal and gives its end as stored. */
const makeDue = (): number => {
	const [session] = store.session;
	if (!session) {
		throw new Error("no session in the store");
	}
	session.expiresAt = new Date(Date.now() + DAYS_LEFT_WHEN_DUE * DAY_MS);
	return session.expiresAt.valueOf();
};

const storedEnd = (): number | undefined =>
	store.session[0]?.expiresAt.valueOf();

describe("the daily renewal of a session", () => {
	let cookie = "";

	beforeAll(async () => {
		cookie = await signUp("renewal@example.test");
	});

	test("a read of a due session says so, and neither renews nor sets a cookie", async () => {
		const end = makeDue();
		const response = await call("/get-session", { headers: { cookie } });
		expect(response.status).toBe(OK);
		const body = (await response.json()) as {
			needsRefresh?: boolean;
			user?: { email: string };
		};
		expect(body.user?.email).toBe("renewal@example.test");
		expect(body.needsRefresh).toBe(true);
		expect(sessionCookieOf(response)).toBeUndefined();
		expect(storedEnd()).toBe(end);
	});

	test("a billing route's own look at the session does not renew either", async () => {
		const end = makeDue();
		const response = await call("/customer/state", { headers: { cookie } });
		expect(sessionCookieOf(response)).toBeUndefined();
		expect(storedEnd()).toBe(end);
	});

	test("the renewal call from the web origin renews and sets the cookie again", async () => {
		const end = makeDue();
		const response = await call("/get-session", {
			body: "{}",
			headers: {
				"content-type": "application/json",
				cookie,
				origin: ENV.CORS_ORIGIN,
			},
			method: "POST",
		});
		expect(response.status).toBe(OK);
		const renewed = sessionCookieOf(response);
		expect(renewed).toContain("Max-Age=604800");
		expect(renewed).toContain("SameSite=Lax");
		expect(renewed?.toLowerCase()).not.toContain("domain=");
		expect(storedEnd()).toBeGreaterThan(end);
	});

	test("a session that is not due is read without a word about renewal", async () => {
		const response = await call("/get-session", { headers: { cookie } });
		const body = (await response.json()) as { needsRefresh?: boolean };
		expect(body.needsRefresh).toBe(false);
		expect(sessionCookieOf(response)).toBeUndefined();
	});
});
