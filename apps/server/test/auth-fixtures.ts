import { memoryAdapter } from "better-auth/adapters/memory";

/*
 * Shared by the auth tests. Example values, not real settings, and a billing
 * service that is down, so no call leaves a test.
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

const SERVER_ERROR = 500;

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
 * answered with a server error and counted, and no call reaches the network.
 */
export const billingServiceDown = () => {
	const realFetch = globalThis.fetch;
	const calls: string[] = [];
	return {
		calls,
		start: () => {
			globalThis.fetch = ((
				input: Parameters<typeof fetch>[0],
				init?: Parameters<typeof fetch>[1]
			) => {
				const url = new URL(
					input instanceof Request ? input.url : String(input)
				);
				if (url.hostname.endsWith("polar.sh")) {
					calls.push(url.pathname);
					return Promise.resolve(
						Response.json({ detail: "down" }, { status: SERVER_ERROR })
					);
				}
				return realFetch(input, init);
			}) as typeof fetch;
		},
		stop: () => {
			globalThis.fetch = realFetch;
		},
	};
};
