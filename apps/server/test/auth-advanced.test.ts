import { describe, expect, test } from "bun:test";
import {
	advancedOptions,
	clientIpHeaders,
	rateLimitOptions,
} from "@mocodb/auth/advanced";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * The cookie and visitor address settings of the auth server, proven on a real
 * better-auth instance with an in-memory database: what the session cookie
 * looks like, and which request header may name the visitor.
 */

/* Example origins, not real deployments. */
const WEB = "https://mocodb.example";
const CLIENT_IP_HEADER = "x-test-client-ip";
const OK = 200;
const TOO_MANY_REQUESTS = 429;
/* better-auth allows three sign-in calls per address in ten seconds. */
const SIGN_IN_LIMIT = 3;
/* And a hundred calls of any other path. */
const DEFAULT_LIMIT = 100;

const createTestAuth = (clientIpHeader?: string) =>
	betterAuth({
		advanced: advancedOptions({ CLIENT_IP_HEADER: clientIpHeader }),
		baseURL: WEB,
		database: memoryAdapter({
			account: [],
			rateLimit: [],
			session: [],
			user: [],
			verification: [],
		}),
		emailAndPassword: { enabled: true },
		rateLimit: {
			...rateLimitOptions({ CLIENT_IP_HEADER: clientIpHeader }),
			enabled: true,
			storage: "database",
		},
		secret: "test-secret-test-secret-test-secret-0123",
		trustedOrigins: [WEB],
	});

type TestAuth = ReturnType<typeof createTestAuth>;

const post = (
	auth: TestAuth,
	path: string,
	body: object,
	headers: Record<string, string> = {}
): Promise<Response> =>
	auth.handler(
		new Request(`${WEB}/api/auth${path}`, {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json", origin: WEB, ...headers },
			method: "POST",
		})
	);

/** One sign-in try with a wrong password; only its status matters. */
const trySignIn = async (
	auth: TestAuth,
	headers: Record<string, string>
): Promise<number> => {
	const response = await post(
		auth,
		"/sign-in/email",
		{ email: "nobody@example.test", password: "wrong-password" },
		headers
	);
	return response.status;
};

describe("CLIENT_IP_HEADER on the auth server", () => {
	test("unset or blank trusts no header at all", () => {
		expect(clientIpHeaders(undefined)).toEqual([]);
		expect(clientIpHeaders("  ")).toEqual([]);
	});

	test("a header name is used in lower case", () => {
		expect(clientIpHeaders(" X-Test-Client-IP ")).toEqual(["x-test-client-ip"]);
	});

	test("a value that cannot be a header name stops the start", () => {
		expect(() => clientIpHeaders("x test")).toThrow("not a header name");
		expect(() => clientIpHeaders("x-a,x-b")).toThrow("not a header name");
	});
});

describe("the session cookie", () => {
	test("is HttpOnly, Secure, SameSite=Lax and names no Domain", async () => {
		const auth = createTestAuth();
		const response = await post(auth, "/sign-up/email", {
			email: "cookie@example.test",
			name: "Cookie Test",
			password: "a-long-test-password",
		});
		expect(response.status).toBe(OK);
		const session = response.headers
			.getSetCookie()
			.find((cookie) => cookie.includes("session_token="));
		expect(session).toBeDefined();
		const attributes = (session ?? "")
			.split(";")
			.slice(1)
			.map((part) => part.trim().toLowerCase());
		expect(attributes).toContain("httponly");
		expect(attributes).toContain("secure");
		expect(attributes).toContain("samesite=lax");
		expect(attributes).toContain("path=/");
		expect(attributes.some((part) => part.startsWith("domain"))).toBe(false);
		expect(session?.startsWith("__Secure-")).toBe(true);
	});
});

describe("the visitor address for sign-in limits", () => {
	test("without CLIENT_IP_HEADER a client-sent forwarding header does not open a new allowance", async () => {
		const auth = createTestAuth();
		const statuses: number[] = [];
		for (let attempt = 0; attempt <= SIGN_IN_LIMIT; attempt += 1) {
			statuses.push(
				// biome-ignore lint/performance/noAwaitInLoops: the limit counts calls in order
				await trySignIn(auth, {
					"x-forwarded-for": `198.51.100.${attempt + 1}`,
					"x-real-ip": `198.51.100.${attempt + 1}`,
					[CLIENT_IP_HEADER]: `198.51.100.${attempt + 1}`,
				})
			);
		}
		expect(statuses.slice(0, SIGN_IN_LIMIT)).not.toContain(TOO_MANY_REQUESTS);
		expect(statuses.at(-1)).toBe(TOO_MANY_REQUESTS);
	});

	test("with CLIENT_IP_HEADER each address has its own allowance, and only that header counts", async () => {
		const auth = createTestAuth(CLIENT_IP_HEADER);
		const first = { [CLIENT_IP_HEADER]: "203.0.113.1" };
		for (let attempt = 0; attempt < SIGN_IN_LIMIT; attempt += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: the limit counts calls in order
			expect(await trySignIn(auth, first)).not.toBe(TOO_MANY_REQUESTS);
		}
		expect(await trySignIn(auth, first)).toBe(TOO_MANY_REQUESTS);
		// A forged X-Forwarded-For next to the trusted header changes nothing.
		expect(
			await trySignIn(auth, { ...first, "x-forwarded-for": "198.51.100.9" })
		).toBe(TOO_MANY_REQUESTS);
		// Another visitor is not held back by the first one.
		expect(
			await trySignIn(auth, { [CLIENT_IP_HEADER]: "203.0.113.2" })
		).not.toBe(TOO_MANY_REQUESTS);
	});

	test("a list in the trusted header is not an address", async () => {
		const auth = createTestAuth(CLIENT_IP_HEADER);
		const statuses: number[] = [];
		for (let attempt = 0; attempt <= SIGN_IN_LIMIT; attempt += 1) {
			statuses.push(
				// biome-ignore lint/performance/noAwaitInLoops: the limit counts calls in order
				await trySignIn(auth, {
					[CLIENT_IP_HEADER]: `198.51.100.${attempt + 1}, 203.0.113.1`,
				})
			);
		}
		expect(statuses.at(-1)).toBe(TOO_MANY_REQUESTS);
	});
});

describe("the session read and the limiter", () => {
	const readSession = async (
		auth: TestAuth,
		headers: Record<string, string> = {}
	): Promise<number> => {
		const response = await auth.handler(
			new Request(`${WEB}/api/auth/get-session`, { headers })
		);
		return response.status;
	};

	test("without CLIENT_IP_HEADER the session read is not counted, so visitors cannot use up each other's", async () => {
		expect(rateLimitOptions({})).toEqual({
			customRules: { "/get-session": false },
		});
		const auth = createTestAuth();
		const statuses = new Set<number>();
		for (let call = 0; call < DEFAULT_LIMIT + SIGN_IN_LIMIT; call += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: the limit counts calls in order
			statuses.add(await readSession(auth));
		}
		expect([...statuses]).toEqual([OK]);
	});

	test("with CLIENT_IP_HEADER each visitor has the ordinary allowance", async () => {
		expect(rateLimitOptions({ CLIENT_IP_HEADER })).toEqual({ customRules: {} });
		const auth = createTestAuth(CLIENT_IP_HEADER);
		const first = { [CLIENT_IP_HEADER]: "203.0.113.1" };
		for (let call = 0; call < DEFAULT_LIMIT; call += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: the limit counts calls in order
			expect(await readSession(auth, first)).toBe(OK);
		}
		expect(await readSession(auth, first)).toBe(TOO_MANY_REQUESTS);
		expect(await readSession(auth, { [CLIENT_IP_HEADER]: "203.0.113.2" })).toBe(
			OK
		);
	});
});
