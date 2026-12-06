import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
	type AuthCallError,
	authErrorMessage,
	NO_ANSWER_MESSAGE,
} from "./error-message";

/** What a sign in or sign up call is given to report its outcome. */
interface AuthCallOptions {
	onError: (context: { error: AuthCallError }) => void;
	onSuccess: () => void;
}

/**
 * One try of the sign in or sign up form. A success goes to the dashboard. A
 * refusal, or a call that got no answer, leaves one line for the form to show
 * until the next try; nothing fails without words.
 */
export const useAuthSubmit = (successMessage: string) => {
	const router = useRouter();
	const [refusal, setRefusal] = useState<string | null>(null);

	const submit = async (
		call: (options: AuthCallOptions) => Promise<unknown>
	): Promise<void> => {
		setRefusal(null);
		try {
			await call({
				onError: ({ error }) => setRefusal(authErrorMessage(error)),
				onSuccess: () => {
					router.push("/dashboard");
					toast.success(successMessage);
				},
			});
		} catch {
			setRefusal(NO_ANSWER_MESSAGE);
		}
	};

	return { refusal, submit };
};
