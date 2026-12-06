import type { BetterAuthOptions } from "better-auth";

/**
 * CLIENT_IP_HEADER as the list of headers better-auth may read the visitor's
 * address from. Unset means none: X-Forwarded-For and its kind can be sent by
 * any client, so no header is trusted until the deployment names the one its
 * reverse proxy always overwrites. Without an address better-auth counts all
 * visitors as one for its rate limits. A value that cannot be a header name
 * throws, so a typo stops the server at startup.
 */
export function clientIpHeaders(value: string | undefined): string[] {
	const name = value?.trim().toLowerCase();
	if (!name) {
		return [];
	}
	try {
		new Headers().has(name);
	} catch (cause) {
		throw new Error(`CLIENT_IP_HEADER is not a header name: ${value}`, {
			cause,
		});
	}
	return [name];
}

/**
 * Cookie and visitor address settings. The web app serves /api/auth on its own
 * origin and passes the calls on, so the session cookie is first-party there:
 * no Domain (the cookie stays on the one host that received it) and
 * SameSite=Lax. Nothing needs SameSite=None any more; the native app keeps its
 * session in its own secure store, not in a browser cookie.
 */
export function advancedOptions(env: { CLIENT_IP_HEADER?: string }) {
	return {
		defaultCookieAttributes: {
			httpOnly: true,
			sameSite: "lax",
			secure: true,
		},
		ipAddress: {
			ipAddressHeaders: clientIpHeaders(env.CLIENT_IP_HEADER),
		},
	} satisfies BetterAuthOptions["advanced"];
}
