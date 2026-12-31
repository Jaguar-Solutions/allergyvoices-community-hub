import { cn } from "@/lib/utils";
import { STATE_LABELS, type ListingState } from "@/program/directory-review";

const STYLES: Record<ListingState, string> = {
  needs_you: "bg-primary/10 text-foreground border-primary/20",
  passed: "bg-background text-foreground border-border",
  approved: "bg-secondary/10 text-secondary-strong border-secondary/20",
  needs_fix: "bg-warning/15 text-warning-foreground border-warning/30",
  rejected: "bg-muted text-muted-foreground border-border",
  waiting: "bg-muted text-muted-foreground border-border",
  gone: "bg-muted text-muted-foreground border-border",
};

export function ReviewBadge({ state }: { state: ListingState }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 font-inter text-xs font-medium", STYLES[state])}>
      {STATE_LABELS[state]}
    </span>
  );
}
