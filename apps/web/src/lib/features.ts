/**
 * Accounts are switched off: nobody signs in, and everything a reader saves
 * (map settings, filters, found marks) stays in their browser's localStorage
 * (lib/local-store.ts). While off, the site shows no sign in, account or Pro
 * link, never asks the auth API for a session, and the account pages
 * (lib/retired-routes.ts) redirect to the map and stay out of robots.txt. The
 * sign in, account and checkout code stays in place behind this switch:
 * setting it to true brings them back as they were.
 */
export const ACCOUNTS_ENABLED: boolean = false;
