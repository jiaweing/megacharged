/**
 * Room for a phone's on-screen keyboard. It covers the bottom of the page
 * without resizing it, and with it a card that rests there. While a list's
 * search box has the focus, `--keyboard` on the page says how much is
 * covered, and those cards sit above it (mb-[var(--keyboard,0px)]).
 */

const COVERED = "--keyboard";
/** Less than this is a browser bar that folds, not a keyboard. */
const KEYBOARD_MIN_PX = 120;
/** Pinched in more than this, the page's own zoom hides its bottom. */
const ZOOMED = 1.01;
/** The keyboard slides away after the box has lost the focus. */
const SETTLE_MS = 1000;

/** How much of the page's bottom something covers, in pixels; 0 when it is no keyboard. */
export function keyboardPx(
	pageHeight: number,
	view: Pick<VisualViewport, "height" | "offsetTop" | "scale">
): number {
	const covered = Math.round(pageHeight - view.height - view.offsetTop);
	return view.scale > ZOOMED || covered < KEYBOARD_MIN_PX ? 0 : covered;
}

/** Follows the keyboard until the returned function is called; that one gives it time to go. */
export function followKeyboard(): () => void {
	const view = window.visualViewport;
	if (!view) {
		return () => undefined;
	}
	const root = document.documentElement;
	const measure = () => {
		root.style.setProperty(
			COVERED,
			`${keyboardPx(root.clientHeight, view)}px`
		);
	};
	measure();
	view.addEventListener("resize", measure);
	view.addEventListener("scroll", measure);
	return () => {
		setTimeout(() => {
			view.removeEventListener("resize", measure);
			view.removeEventListener("scroll", measure);
			if (!document.activeElement?.closest("[data-list-search]")) {
				root.style.removeProperty(COVERED);
			}
		}, SETTLE_MS);
	};
}
