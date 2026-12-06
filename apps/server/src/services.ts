import { createAuth } from "@mocodb/auth";
import { createDb } from "@mocodb/db";

import { authConfig } from "./auth-config";
import { ENV } from "./env.server";
import { parseOrigins } from "./origins";

/** Web origins from CORS_ORIGIN, shared by the CORS middleware and auth. */
export const webOrigins = parseOrigins(ENV.CORS_ORIGIN);

const [primaryOrigin, ...otherOrigins] = webOrigins as [string, ...string[]];

export const db = await createDb(ENV);
export const auth = createAuth(
	authConfig(ENV, primaryOrigin),
	db,
	otherOrigins
);
