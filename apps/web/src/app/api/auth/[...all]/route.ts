import { forwardAuth } from "@/lib/auth/forward";
import { authUpstream, clientIpHeader } from "@/lib/auth/upstream";
import { log } from "@/lib/evlog";

/**
 * Auth is served on the web origin: every /api/auth/* call is passed on to
 * the auth API, and the session cookie it sets belongs to this host. HEAD and
 * OPTIONS are named so they get the same plain refusal as any other method
 * that is not GET or POST, instead of the framework's own answers.
 */
const handler = (request: Request): Promise<Response> =>
	forwardAuth(request, {
		clientIpHeader: clientIpHeader(),
		onUnreachable: (failure) =>
			log.error({ action: "auth-forward", ...failure, status: 502 }),
		upstream: authUpstream(),
	});

export { handler as GET, handler as HEAD, handler as OPTIONS, handler as POST };
