import { BRAND_PATH } from "@mocodb/game-data/site";
import Link from "next/link";

/** The links of the page footer, beside the fan notice. */
export function FootLinks() {
	return (
		<Link
			className="whitespace-nowrap rounded-sm font-bold text-sm text-white underline underline-offset-4 outline-none hover:text-moco-cyan focus-visible:ring-3 focus-visible:ring-moco-cyan/60"
			href={BRAND_PATH}
		>
			Brand kit
		</Link>
	);
}
