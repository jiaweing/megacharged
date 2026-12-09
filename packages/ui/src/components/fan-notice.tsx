import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

import { Wordmark } from "./wordmark";

/**
 * Site footer with the notice that Supercell's Fan Content Policy asks for.
 * Keep it on every page of the web app. Its children are the footer's own
 * links (the brand kit), set after the notice.
 */
function FanNotice({
	children,
	className,
	...props
}: React.ComponentProps<"footer">) {
	return (
		<footer
			className={cn("bg-moco-plum text-white", className)}
			data-slot="fan-notice"
			{...props}
		>
			<div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 md:flex-row md:items-center md:gap-10 md:px-8">
				<Wordmark className="text-lg" onDark />
				<p className="max-w-3xl font-medium text-sm/relaxed text-white/80">
					Megacharged is a fan site. This material is unofficial and is not
					endorsed by Supercell. For more information see Supercell&apos;s Fan
					Content Policy:{" "}
					<a
						className="font-bold text-moco-cyan underline underline-offset-4 hover:text-white"
						href="https://www.supercell.com/fan-content-policy"
						rel="noreferrer"
						target="_blank"
					>
						www.supercell.com/fan-content-policy
					</a>
					.
				</p>
				{children ? (
					<nav aria-label="About this site" className="md:ml-auto">
						{children}
					</nav>
				) : null}
			</div>
		</footer>
	);
}

export { FanNotice };
