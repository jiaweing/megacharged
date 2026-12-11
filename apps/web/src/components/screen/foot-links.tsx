import { BRAND_PATH } from "@mocodb/game-data/site";
import Link from "next/link";

/**
 * The links of the page footer, beside the fan notice. The brand kit is not
 * prefetched: its logo files would load on every page and go unused.
 */
export function FootLinks() {
	return (
		<Link
			className="whitespace-nowrap rounded-sm font-bold text-sm text-white underline underline-offset-4 outline-none hover:text-moco-cyan focus-visible:ring-3 focus-visible:ring-moco-cyan/60"
			href={BRAND_PATH}
			prefetch={false}
		>
			Brand kit
		</Link>
	);
}
