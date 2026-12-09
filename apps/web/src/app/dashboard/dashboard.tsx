"use client";
import { Button } from "@mocodb/ui/components/button";
import { Tag } from "@mocodb/ui/components/tag";
import type { models } from "@polar-sh/sdk/2026-10";

import { authClient } from "@/lib/auth-client";

export default function Dashboard({
	billingEnabled,
	customerState,
	session,
}: {
	billingEnabled: boolean;
	customerState: models.CustomerState | null | undefined;
	session: typeof authClient.$Infer.Session;
}) {
	const hasProSubscription =
		(customerState?.active_subscriptions?.length ?? 0) > 0;

	return (
		<div
			className={billingEnabled ? "grid gap-5 md:grid-cols-2" : "grid gap-5"}
		>
			{billingEnabled ? (
				<PlanCard hasProSubscription={hasProSubscription} />
			) : null}
			<AccountCard session={session} />
		</div>
	);
}

function PlanCard({ hasProSubscription }: { hasProSubscription: boolean }) {
	return (
		<div className="flex flex-col items-start gap-5 rounded-3xl bg-card p-6 text-card-foreground shadow-[0_4px_0_var(--surface-lip)] md:p-8">
			<Tag tone={hasProSubscription ? "orange" : "chaos"}>Your plan</Tag>
			<p className="moco-display text-6xl text-heading md:text-7xl">
				{hasProSubscription ? "Pro" : "Free"}
			</p>
			<p className="font-medium text-base/snug text-muted-foreground">
				{hasProSubscription
					? "You are on the Pro plan. Thank you for backing Megacharged."
					: "You are on the Free plan. Pro helps keep Megacharged running."}
			</p>
			{hasProSubscription ? (
				<Button
					onClick={async () => await authClient.customer.portal()}
					size="lg"
				>
					Manage Subscription
				</Button>
			) : (
				<Button
					onClick={async () => await authClient.checkout({ slug: "pro" })}
					size="lg"
					variant="cta"
				>
					Upgrade to Pro
				</Button>
			)}
		</div>
	);
}

function AccountCard({
	session,
}: {
	session: typeof authClient.$Infer.Session;
}) {
	return (
		<div className="flex flex-col items-start gap-5 rounded-3xl bg-card p-6 text-card-foreground shadow-[0_4px_0_var(--surface-lip)] md:p-8">
			<Tag tone="navy">Account</Tag>
			<dl className="grid w-full gap-4">
				<div>
					<dt className="font-black font-heading text-muted-foreground text-xs uppercase tracking-wide">
						Name
					</dt>
					<dd className="mt-1 break-words font-semibold text-lg">
						{session.user.name}
					</dd>
				</div>
				<div>
					<dt className="font-black font-heading text-muted-foreground text-xs uppercase tracking-wide">
						Email
					</dt>
					<dd className="mt-1 break-all font-semibold text-lg">
						{session.user.email}
					</dd>
				</div>
			</dl>
		</div>
	);
}
