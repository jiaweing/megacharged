import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * Shared by the auth tests. Example values, not real settings, and a billing
 * service that is down. While it is down no call leaves a test: one to any
 * other host is refused, and fails the test file when the service comes back.
 */

export const WEB_ORIGIN = "https://mocodb.example";
export const CLIENT_IP_HEADER = "x-test-client-ip";

/** What the auth server is started with, as authOptions takes it. */
export const AUTH_ENV = {
	BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
	BETTER_AUTH_URL: WEB_ORIGIN,
	CLIENT_IP_HEADER,
	CORS_ORIGIN: WEB_ORIGIN,
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SUCCESS_URL: `${WEB_ORIGIN}/success`,
} as const;

export const OK = 200;
/** What the billing service answers while it is down. */
export const SERVER_ERROR = 500;

/**
 * An empty store in memory, and the adapter on it. The adapter swaps the lists
 * of the store as it writes, so a test that looks inside keeps the store, not
 * a list.
 */
export const memoryStore = () => {
	const store = {
		account: [] as Record<string, unknown>[],
		rateLimit: [] as Record<string, unknown>[],
		session: [] as { expiresAt: Date }[],
		user: [] as Record<string, unknown>[],
		verification: [] as Record<string, unknown>[],
	};
	return { adapter: memoryAdapter(store), store };
};

/**
 * Takes the billing service down while a test file runs: every call to it is
 * answered with a server error and counted. A call to any other host is
 * refused, so nothing reaches the network, and stop() throws when there was
 * one, also when the caller swallowed the refusal.
 */
export const billingServiceDown = () => {
	const realFetch = globalThis.fetch;
	const calls: string[] = [];
	const refused: string[] = [];
	return {
		calls,
		start: () => {
			globalThis.fetch = ((input: Parameters<typeof fetch>[0]) => {
				const url = new URL(
					input instanceof Request ? input.url : String(input)
				);
				if (url.hostname.endsWith("polar.sh")) {
					calls.push(url.pathname);
					return Promise.resolve(
						Response.json({ detail: "down" }, { status: SERVER_ERROR })
					);
				}
				refused.push(url.host);
				return Promise.reject(
					new Error(`A test called ${url.host}, which is not stood in for`)
				);
			}) as typeof fetch;
		},
		stop: () => {
			globalThis.fetch = realFetch;
			if (refused.length > 0) {
				throw new Error(
					`Tests called hosts that are not stood in for: ${refused.join(", ")}`
				);
			}
		},
	};
};
