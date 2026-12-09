"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import { useEffect } from "react";

import "../index.css";

/** Shown when the site's own frame broke, so it brings its own page. */
export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error(error);
	}, [error]);

	return (
		<html lang="en">
			<body className="antialiased">
				<main className="flex min-h-svh flex-col">
					<section className="moco-band flex flex-1 items-center overflow-hidden">
						<div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-5 px-5 py-16">
							<Tag tone="orange">Something broke</Tag>
							<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
								Megacharged <span className="text-moco-cyan">tripped</span>
							</h1>
							<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
								The site hit an error while loading. Try again in a moment.
							</p>
							<div className="flex flex-wrap gap-3">
								<button
									className={buttonVariants({ size: "lg", variant: "cta" })}
									onClick={reset}
									type="button"
								>
									Try again
								</button>
								{/* A plain link: the app around it may be what broke. */}
								<a
									className={buttonVariants({
										size: "lg",
										variant: "secondary",
									})}
									href="/"
								>
									Open the map
								</a>
							</div>
							{error.digest ? (
								<p className="font-medium text-sm text-white/60">
									Error code {error.digest}
								</p>
							) : null}
						</div>
					</section>
				</main>
			</body>
		</html>
	);
}
