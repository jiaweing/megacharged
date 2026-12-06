import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { authOptions } from "@mocodb/auth";
import { betterAuth } from "better-auth";

import { AUTH_ENV, billingServiceDown, memoryStore } from "./auth-fixtures";

/*
 * The daily renewal of a session, on the settings the auth server starts with
 * and a store in memory. A read never renews, whoever makes it: a renewal done
 * for a server component's read would set a cookie the browser never gets.
 * Only the renewal call of the browser's auth client renews, and only from a
 * web origin the server knows.
 */

const OK = 200;
const FORBIDDEN = 403;
const SERVER_ERROR = 500;
const DAY_MS = 86_400_000;
/* Two days into a week's session: past the one day after which it is renewed. */
const DAYS_LEFT_WHEN_DUE = 5;

/*
 * Under test better-auth leaves its origin check off unless it is told
 * otherwise, so it is told here: the check is on, as on a real server.
 */
const { adapter, store } = memoryStore();
const options = authOptions(AUTH_ENV, adapter);
const auth = betterAuth({
	...options,
	advanced: { ...options.advanced, disableOriginCheck: false },
});

const billing = billingServiceDown();
beforeAll(billing.start);
afterAll(billing.stop);

const call = (path: string, init: RequestInit = {}): Promise<Response> =>
	auth.handler(
		new Request(`${AUTH_ENV.BETTER_AUTH_URL}/api/auth${path}`, init)
	);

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
		headers: {
			"content-type": "application/json",
			origin: AUTH_ENV.CORS_ORIGIN,
		},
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
		// Past the session check, and stopped by the billing service being down.
		expect(response.status).toBe(SERVER_ERROR);
		expect(billing.calls.length).toBeGreaterThan(0);
		expect(sessionCookieOf(response)).toBeUndefined();
		expect(storedEnd()).toBe(end);
	});

	const renewalCall = (origin: string): Promise<Response> =>
		call("/get-session", {
			body: "{}",
			headers: { "content-type": "application/json", cookie, origin },
			method: "POST",
		});

	test("a renewal call from a foreign origin is refused and renews nothing", async () => {
		const end = makeDue();
		const response = await renewalCall("https://other.example");
		expect(response.status).toBe(FORBIDDEN);
		expect(sessionCookieOf(response)).toBeUndefined();
		expect(storedEnd()).toBe(end);
	});

	test("the renewal call from the web origin renews and sets the cookie again", async () => {
		const end = makeDue();
		const response = await renewalCall(AUTH_ENV.CORS_ORIGIN);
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
