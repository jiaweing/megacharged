/**
 * Paid plans stay hidden until a real Polar product exists.
 * Polar is still wired to sandbox with a placeholder product, so a checkout
 * on prod cannot take a real payment. Set NEXT_PUBLIC_BILLING_ENABLED=true
 * at build time only once production Polar is configured.
 */
export const BILLING_ENABLED =
	process.env.NEXT_PUBLIC_BILLING_ENABLED === "true";
