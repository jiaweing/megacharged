import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import type * as React from "react";

/** The white form card used by sign in and sign up, on a navy band. */
export function AuthPanel({ children }: { children: React.ReactNode }) {
	return (
		<div className="moco-band flex flex-1 items-start justify-center overflow-hidden px-4 pt-10 pb-28 md:pt-16 md:pb-40">
			<Shards />
			<div className="relative w-full max-w-md rounded-3xl bg-card p-6 text-card-foreground shadow-[0_8px_0_rgb(0_0_0/0.35)] md:p-8">
				{children}
			</div>
			{/* Nothing follows the card but the footer, so the slash cuts into the
			    footer's plum instead of leaving a strip of page colour. */}
			<div className="moco-slash [--slash:var(--moco-plum)]" />
		</div>
	);
}

/**
 * Why a sign in or sign up was refused. It stays on the form until the next
 * try, and screen readers announce it.
 */
export function AuthError({ message }: { message: string | null }) {
	if (!message) {
		return null;
	}
	return (
		<p
			className="rounded-xl bg-destructive/10 px-4 py-3 font-semibold text-destructive text-sm"
			role="alert"
		>
			{message}
		</p>
	);
}

export function AuthTitle({ children }: { children: React.ReactNode }) {
	return (
		<div className="mb-7 flex flex-col items-center gap-3 text-center">
			<Tag tone="violet">Hunter login</Tag>
			<h1 className="text-4xl md:text-5xl">{children}</h1>
		</div>
	);
}
