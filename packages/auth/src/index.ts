import { expo } from "@better-auth/expo";
import type { Database } from "@mocodb/db";
import { checkout, polar, portal } from "@polar-sh/better-auth";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";

import { advancedOptions, rateLimitOptions } from "./advanced";
import { createPolarClient } from "./lib/payments";

export interface AuthConfig {
	BETTER_AUTH_SECRET: string;
	BETTER_AUTH_URL: string;
	CLIENT_IP_HEADER?: string;
	CORS_ORIGIN: string;
	POLAR_ACCESS_TOKEN: string;
	POLAR_SUCCESS_URL: string;
}

/**
 * Everything better-auth is started with, on any store. Kept apart from
 * createAuth so a test can run the same settings on a store in memory.
 */
export function authOptions(
	env: AuthConfig,
	database: NonNullable<BetterAuthOptions["database"]>,
	desktopOrigins: readonly string[] = []
) {
	return {
		advanced: advancedOptions(env),
		baseURL: env.BETTER_AUTH_URL,
		database,
		emailAndPassword: { enabled: true },
		plugins: [
			polar({
				client: createPolarClient(env),
				// Off: a new account must not depend on the billing service being
				// reachable. Polar creates the customer at the first checkout, from
				// the user id the checkout carries as external customer id.
				createCustomerOnSignUp: false,
				use: [
					checkout({
						authenticatedUsersOnly: true,
						products: [{ productId: "your-product-id", slug: "pro" }],
						successUrl: env.POLAR_SUCCESS_URL,
					}),
					portal(),
				],
			}),
			expo(),
		],
		rateLimit: rateLimitOptions(env),
		secret: env.BETTER_AUTH_SECRET,
		trustedOrigins: [
			env.CORS_ORIGIN,
			...desktopOrigins,
			"mocodb://",
			"exp://",
			"http://localhost:8081",
		],
	} satisfies BetterAuthOptions;
}

export function createAuth(
	env: AuthConfig,
	database: Database,
	desktopOrigins: readonly string[] = []
) {
	return betterAuth(authOptions(env, mongodbAdapter(database), desktopOrigins));
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];
