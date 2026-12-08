import { FanNotice } from "@mocodb/ui/components/fan-notice";
import type { ReactNode } from "react";

import Header from "@/components/header";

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
			{/* The band's colour runs on down to the footer (its slash takes the
			    same colour), so a short page leaves no empty strip of page ground. */}
			<div className="flex-1 bg-band [&_.moco-slash]:[--slash:var(--band)]">
				{children}
			</div>
			<SiteFoot standIn>
				<FanNotice />
			</SiteFoot>
		</div>
	);
}
