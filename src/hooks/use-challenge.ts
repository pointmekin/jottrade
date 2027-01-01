import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import type { ChallengeForm } from "@/lib/challenge-form";
import { QueryKey } from "@/lib/query-keys";
import { deviceClock } from "@/lib/trading-day";
import { getChallenge, getChallengeStart } from "@/server/challengeActions";
import { getRiskRules } from "@/server/riskRuleActions";

/** The rules that an account has now. Undefined while they load, and without any. */
export function useSavedRules(portfolioId: number | undefined) {
	const { data: session } = authClient.useSession();
	const query = useQuery({
		queryKey: [QueryKey.RiskRules, session?.user.id, portfolioId],
		queryFn: () => getRiskRules({ data: { portfolioId: portfolioId ?? 0 } }),
		enabled: Boolean(session?.user.id) && portfolioId !== undefined,
	});
	return query.data?.current?.rules;
}

const inputOf = (portfolioId: number, form: ChallengeForm) => ({
	portfolioId,
	form,
	timeZone: deviceClock().timeZone,
});

export function useChallenge(portfolioId: number, form: ChallengeForm) {
	const input = inputOf(portfolioId, form);
	return useQuery({
		queryKey: [QueryKey.Challenge, input],
		queryFn: () => getChallenge({ data: input }),
	});
}

export function useChallengeStart(
	portfolioId: number,
	form: ChallengeForm,
	day: string,
) {
	const input = { ...inputOf(portfolioId, form), day };
	return useQuery({
		queryKey: [QueryKey.ChallengeStart, input],
		queryFn: () => getChallengeStart({ data: input }),
	});
}
