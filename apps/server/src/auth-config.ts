import type { AuthConfig } from "@mocodb/auth";

/** The auth settings that come from the environment as they are. */
type AuthEnv = Readonly<Omit<AuthConfig, "CORS_ORIGIN">>;

/**
 * The settings for auth, each read by name. The environment object answers a
 * read of one name but lists no names, so a spread of it copies nothing: auth
 * would start without the Polar token and without CLIENT_IP_HEADER, and take
 * its secret and address from process.env only by better-auth's own fallback.
 */
export const authConfig = (
	env: AuthEnv,
	primaryOrigin: string
): AuthConfig => ({
	BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
	BETTER_AUTH_URL: env.BETTER_AUTH_URL,
	CLIENT_IP_HEADER: env.CLIENT_IP_HEADER,
	CORS_ORIGIN: primaryOrigin,
	POLAR_ACCESS_TOKEN: env.POLAR_ACCESS_TOKEN,
	POLAR_SUCCESS_URL: env.POLAR_SUCCESS_URL,
});
