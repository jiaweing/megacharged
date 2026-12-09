import { FanNotice } from "@mocodb/ui/components/fan-notice";
import type { ReactNode } from "react";

import Header from "@/components/header";

import { FootLinks } from "./foot-links";
import { SiteFoot } from "./site-foot";

/**
 * A page shown in place of another one: not found, or an error. At an
 * address of the map screen the layout leaves the top bar and the footer to
 * the screen, which is not there now, so this page draws both; at every
 * other address the layout's own are on and these two stay off.
 */
export function StandInPage({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-1 flex-col">
			<Header standIn />
			{/* The band itself grows down to the footer, with its message held a
			    little above the middle, so the shards spread over the whole space
			    and a tall screen keeps no empty slab under them. Its slash takes
			    the band's colour, as nothing of the page ground shows here. */}
			<div className="flex flex-1 flex-col bg-band [&>section]:flex [&>section]:flex-1 [&>section]:flex-col [&>section]:justify-center [&_.moco-slash]:[--slash:var(--band)]">
				{children}
			</div>
			<SiteFoot standIn>
				<FanNotice>
					<FootLinks />
				</FanNotice>
			</SiteFoot>
		</div>
	);
}
