/** What is under a finger that lands inside a drawer. */
export interface UnderTouch {
	/** The list there that scrolls up and down. */
	list?: Element;
	/** Something there uses a sideways drag itself: a row that scrolls, a slider, a model. */
	sideways: boolean;
	/** Something there uses an up and down drag itself. */
	upright: boolean;
}

/** Text picked inside the box: the finger moves its handles. */
export function picksText(box: Element): boolean {
	const picked = window.getSelection();
	return Boolean(
		picked && !picked.isCollapsed && box.contains(picked.anchorNode)
	);
}

const SCROLLS = ["auto", "scroll"];

/** Reads the parts from the one touched up to the drawer's card. */
export function underTouch(target: Element, card: Element): UnderTouch {
	const under: UnderTouch = { sideways: false, upright: false };
	for (
		let part: Element | null = target;
		part && part !== card;
		part = part.parentElement
	) {
		const { overflowX, overflowY, touchAction } = getComputedStyle(part);
		if (
			SCROLLS.includes(overflowX) &&
			part.scrollWidth > part.clientWidth + 1
		) {
			under.sideways = true;
		}
		if (
			SCROLLS.includes(overflowY) &&
			part.scrollHeight > part.clientHeight + 1
		) {
			under.list ??= part;
		}
		// `touch-action` names the drags a part leaves to the page.
		if (touchAction === "none") {
			under.sideways = true;
			under.upright = true;
		} else if (touchAction === "pan-y") {
			under.sideways = true;
		} else if (touchAction === "pan-x") {
			under.upright = true;
		}
		if (part.matches("input[type='range']")) {
			under.sideways = true;
		}
	}
	return under;
}
