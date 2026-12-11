import { expect, test } from "bun:test";

import { countLabel } from "./record-text";

test("a card's label is singular after a 1 and plural otherwise", () => {
	expect(countLabel("1", "Steps")).toBe("step");
	expect(countLabel("12", "Steps")).toBe("steps");
	expect(countLabel("1", "Hit points")).toBe("hit point");
	expect(countLabel("1", "Damage")).toBe("damage");
	expect(countLabel("1", "Bonus")).toBe("bonus");
	expect(countLabel("1", "Pass")).toBe("pass");
});
