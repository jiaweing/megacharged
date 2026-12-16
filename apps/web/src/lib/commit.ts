/**
 * The commit this checkout was exported from. The images are built from a
 * `git archive`, which writes the commit in here (export-subst in
 * .gitattributes); in a clone the marker stays as it is.
 */
const EXPORTED: string = "$Format:%H$";

const FULL_SHA = /^[0-9a-f]{40}$/;

/** Null in a clone, where the source may hold more than its last commit. */
export const exportedCommit: string | null = FULL_SHA.test(EXPORTED)
	? EXPORTED
	: null;
