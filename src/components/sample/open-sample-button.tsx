import { Button } from "@/components/ui/button";
import { useOpenSample } from "@/hooks/use-sample-account";

export function OpenSampleButton({ size }: { size?: "sm" }) {
	const open = useOpenSample();
	return (
		<>
			<Button
				variant="outline"
				size={size}
				disabled={open.isPending}
				onClick={() => open.mutate()}
			>
				{open.isPending
					? "Opening the sample…"
					: "Look around with a sample account"}
			</Button>
			{open.isError && (
				<p role="alert" className="basis-full text-sm text-warning">
					The sample account did not open. Check your connection, then try
					again.
				</p>
			)}
		</>
	);
}
