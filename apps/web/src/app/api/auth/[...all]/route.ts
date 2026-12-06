import { forwardAuth } from "@/lib/auth/forward";
import { authUpstream, clientIpHeader } from "@/lib/auth/upstream";

/**
 * Auth is served on the web origin: every /api/auth/* call is passed on to
 * the auth API, and the session cookie it sets belongs to this host.
 */
const handler = (request: Request): Promise<Response> =>
	forwardAuth(request, {
		clientIpHeader: clientIpHeader(),
		upstream: authUpstream(),
	});

export { handler as GET, handler as POST };
