/** What a refused auth call reports: the API's error body and the HTTP status. */
export interface AuthCallError {
	code?: string;
	message?: string;
	status?: number;
	statusText?: string;
}

const EXISTING_ACCOUNT =
	"An account with this email already exists. Sign in instead.";

/** Refusals that deserve clearer words than the API's own. */
const BY_CODE: Record<string, string> = {
	USER_ALREADY_EXISTS: EXISTING_ACCOUNT,
	USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: EXISTING_ACCOUNT,
};

/** The line for a call that got no answer at all: offline, or the connection dropped. */
export const NO_ANSWER_MESSAGE =
	"Could not reach Megacharged. Check your connection and try again.";

const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

/**
 * The line a sign in or sign up form shows for a refused call. Never empty:
 * an answer without a readable body still tells the visitor that it failed.
 * A failure on our side (5xx) gets our own words: its message is written for
 * the server log and can name internal services.
 */
export const authErrorMessage = (error: AuthCallError): string => {
	const known = error.code ? BY_CODE[error.code] : undefined;
	if (known) {
		return known;
	}
	if (error.status === TOO_MANY_REQUESTS) {
		return "Too many attempts. Wait a moment and try again.";
	}
	if (error.status !== undefined && error.status >= SERVER_ERROR) {
		return "Something went wrong on our side. Try again in a moment.";
	}
	return (
		error.message?.trim() ||
		error.statusText?.trim() ||
		"Something went wrong. Try again."
	);
};
