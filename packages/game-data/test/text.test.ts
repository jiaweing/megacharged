import { expect, test } from "bun:test";

import { plainGameText } from "../src/text";

test("plainGameText drops colour, bold and paragraph tags and keeps line breaks", () => {
	expect(
		plainGameText("<P>Go <B>now</B>!</P><P><cE87A00>Fast</c><BR/>please</P>")
	).toBe("Go now!\nFast\nplease");
	expect(plainGameText("grab that bow\nand go")).toBe("grab that bow\nand go");
});
