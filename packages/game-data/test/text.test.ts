import { expect, test } from "bun:test";

import { plainGameText } from "../src/text";

test("plainGameText drops colour, bold and paragraph tags and keeps line breaks", () => {
	expect(
		plainGameText("<P>Go <B>now</B>!</P><P><cE87A00>Fast</c><BR/>please</P>")
	).toBe("Go now!\nFast\nplease");
	expect(plainGameText("grab that bow\nand go")).toBe("grab that bow\nand go");
});

test("a word marked with <P> stays in its sentence", () => {
	expect(
		plainGameText(
			"Deals <P>heavy</P>  damage.\\n\\n<P>MUTATION</P>\\nHits twice."
		)
	).toBe("Deals heavy damage.\nMUTATION\nHits twice.");
});
