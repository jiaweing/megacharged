import type { BetterAuthOptions } from "better-auth";

type RateLimitOptions = NonNullable<BetterAuthOptions["rateLimit"]>;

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
 * SameSite=Lax. The native app on a phone keeps its session in its own secure
 * store, not in a browser cookie. Its browser preview (expo start --web) does
 * use the cookie, and with Lax that works where the preview and the API are on
 * one site, as on localhost.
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

/**
 * A session read never writes. When the session is due for its daily renewal
 * the read says so, and the browser's auth client then asks for the renewal
 * with a call of its own, through the web origin, and gets the renewed cookie.
 * Without this the first read of the day renews: on a signed-in page that is
 * the server component's read, which cannot hand a cookie on to the browser,
 * so the renewal would be lost and the visitor signed out a week after sign in.
 * It holds for every route that needs a session, the billing routes included.
 */
export function sessionOptions() {
	return {
		deferSessionRefresh: true,
	} satisfies BetterAuthOptions["session"];
}

/**
 * The limiter when the deployment names no visitor address header.
 * better-auth then counts the whole site as one visitor per path. For sign in
 * and sign up that stays as it is: three tries in ten seconds for everyone
 * together is the safe side, and the reason a deployment should set
 * CLIENT_IP_HEADER. The session read is taken out of the count, because every
 * page view makes one, and a ceiling shared by all visitors would show
 * signed-in people as signed out under ordinary traffic. With CLIENT_IP_HEADER
 * set nothing is changed: each visitor has their own allowance on every path.
 */
export function rateLimitOptions(env: {
	CLIENT_IP_HEADER?: string;
}): RateLimitOptions {
	const hasVisitorAddress = clientIpHeaders(env.CLIENT_IP_HEADER).length > 0;
	const customRules: RateLimitOptions["customRules"] = hasVisitorAddress
		? {}
		: { "/get-session": false };
	return { customRules };
}
