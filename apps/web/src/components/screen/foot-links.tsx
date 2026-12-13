import { BRAND_PATH, SOURCE_URL } from "@mocodb/game-data/site";
import Link from "next/link";

const FOOT_LINK =
	"whitespace-nowrap rounded-sm font-bold text-sm text-white underline underline-offset-4 outline-none hover:text-moco-cyan focus-visible:ring-3 focus-visible:ring-moco-cyan/60";

/**
 * The links of the page footer, beside the fan notice: the brand kit and the
 * site's open source code. The brand kit is not prefetched: its logo files
 * would load on every page and go unused.
 */
export function FootLinks() {
	return (
		<div className="flex flex-wrap items-center gap-x-5 gap-y-2">
			<Link className={FOOT_LINK} href={BRAND_PATH} prefetch={false}>
				Brand kit
			</Link>
			<a
				className={FOOT_LINK}
				href={SOURCE_URL}
				rel="noreferrer"
				target="_blank"
			>
				Source code
			</a>
		</div>
	);
}
