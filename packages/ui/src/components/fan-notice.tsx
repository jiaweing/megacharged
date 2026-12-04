import { cn } from "@mocodb/ui/lib/utils";
import type * as React from "react";

import { Wordmark } from "./wordmark";

/**
 * Site footer with the notice that Supercell's Fan Content Policy asks for.
 * Keep it on every page of the web app and the docs.
 */
function FanNotice({ className, ...props }: React.ComponentProps<"footer">) {
	return (
		<footer
			className={cn("bg-moco-navy text-white", className)}
			data-slot="fan-notice"
			{...props}
		>
			<div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 md:flex-row md:items-center md:gap-10 md:px-8">
				<Wordmark className="text-lg" onDark />
				<p className="max-w-3xl font-medium text-sm/relaxed text-white/80">
					mocodb is a fan site. This material is unofficial and is not endorsed
					by Supercell. For more information see Supercell&apos;s Fan Content
					Policy:{" "}
					<a
						className="font-bold text-moco-mint underline underline-offset-4 hover:text-white"
						href="https://www.supercell.com/fan-content-policy"
						rel="noreferrer"
						target="_blank"
					>
						www.supercell.com/fan-content-policy
					</a>
					.
				</p>
			</div>
		</footer>
	);
}

export { FanNotice };
