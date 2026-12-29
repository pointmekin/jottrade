import { Button } from "@/components/ui/button";
import { GithubMark } from "./github-mark";
import { REPOSITORY_URL } from "./links";

export const RepositoryLink = () => (
	<Button asChild size="lg" variant="outline" className="h-12 px-5 text-base">
		<a href={REPOSITORY_URL}>
			<GithubMark />
			View on GitHub
		</a>
	</Button>
);
