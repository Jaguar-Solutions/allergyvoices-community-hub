import { cn } from "@/lib/utils";
import { REVIEW_LABELS, type ReviewStatus } from "@/program/directory-review";

const STYLES: Record<ReviewStatus, string> = {
  pending: "bg-primary/10 text-foreground border-primary/20",
  approved: "bg-secondary/10 text-secondary-strong border-secondary/20",
  needs_fix: "bg-warning/15 text-warning-foreground border-warning/30",
  rejected: "bg-muted text-muted-foreground border-border",
};

export function ReviewBadge({ status }: { status: ReviewStatus }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 font-inter text-xs font-medium", STYLES[status])}>
      {REVIEW_LABELS[status]}
    </span>
  );
}
