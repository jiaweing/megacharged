import { buttonVariants } from "@mocodb/ui/components/button";
import Link from "next/link";

/** The top bar's Sign In button: a plain link to the sign in page. */
export function SignInLink() {
	return (
		<Link
			className={buttonVariants({ size: "sm", variant: "cta" })}
			href="/login"
		>
			Sign In
		</Link>
	);
}
