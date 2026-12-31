import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ExternalLink } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Container, PageLayout, Section } from "@/components/layout";
import { AdminGate } from "@/components/admin/AdminGate";
import { ReviewBadge } from "@/components/admin/ReviewBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { BUSINESS_TYPES, RESOURCE_TYPES, type PublicLocation, type PublicResource } from "@/program/directory";
import { fetchDirectory, reviewListing } from "@/program/directory-api";
import { drafts, lastViewed } from "@/program/directory-session";
import {
  addressesConfirmed, allergenCheck, isWebLink, nextToReview, progress, REASONS, REVIEW_LABELS, shortReasons, stateOf, type DirectoryRow, type Evidence, type Reason, type ReviewStatus,
} from "@/program/directory-review";

const pathTo = (row: Pick<DirectoryRow, "metro" | "id">) => `/admin/directory/${row.metro}/${row.id}`;

function DetailInner() {
  const { metro = "", id = "" } = useParams();
  const { search } = useLocation();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-directory", metro],
    queryFn: () => fetchDirectory(metro),
  });
  const row = data?.find((r) => r.id === id);
  // Kept here because new details replace the whole review form, message included.
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);

  const [last, setLast] = useState<{ id: string; name: string; status: ReviewStatus } | null>(null);
  useEffect(() => { lastViewed.id = id; }, [id]);

  return (
    <PageLayout>
      <SEOHead title={row ? `Review ${row.name}` : "Review a restaurant"} description="Admin dashboard" noindex />
      <Section className="pt-28 md:pt-32" spacing="sm">
        <Container width="wide">
          <Button asChild variant="ghost" size="sm" className="mb-6">
            <Link to={{ pathname: "/admin/directory", search }}>
              <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />Researched restaurants
            </Link>
          </Button>
          {last && last.id !== id && (
            <p className="mb-6 font-inter text-sm text-muted-foreground">
              Last decision: {last.name}, {REVIEW_LABELS[last.status].toLowerCase()}.{" "}
              <Link to={{ pathname: pathTo({ metro, id: last.id }), search }} className="text-foreground underline underline-offset-4 hover:text-primary">
                Change<span className="sr-only"> the decision on {last.name}</span>
              </Link>
            </p>
          )}
          {isLoading && <div className="flex justify-center py-16"><LoadingSpinner /></div>}
          {isError && <p role="alert" className="font-inter text-muted-foreground">Could not load this restaurant. Check your connection and reload the page.</p>}
          {data && !row && <p className="font-inter text-muted-foreground">There is no such restaurant in this metro area.</p>}
          {/* The key starts a clean form for each restaurant and each version of its details. */}
          {row && <Review key={`${row.id} ${row.content_version} ${row.reviewed_at}`} row={row} rows={data!} onDecided={setLast}
            problem={problem?.id === row.id ? problem.message : null}
            onProblem={(message) => setProblem(message ? { id: row.id, message } : null)} />}
        </Container>
      </Section>
    </PageLayout>
  );
}

function Review({ row, rows, problem, onProblem, onDecided }: {
  row: DirectoryRow; rows: DirectoryRow[]; problem: string | null; onProblem: (message: string | null) => void;
  onDecided: (last: { id: string; name: string; status: ReviewStatus }) => void;
}) {
  const { listing } = row;
  const { toast } = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const draftKey = pathTo(row);
  const [note, setNoteText] = useState(drafts.get(draftKey) ?? "");
  const setNote = (text: string) => { setNoteText(text); drafts.set(draftKey, text); };
  const [looked, setLooked] = useState(false);
  const done = progress(rows);
  const next = nextToReview(rows, row);
  const mustLook = listing.resources.some((r) => allergenCheck(r).notRecorded.length > 0);
  const unopened = listing.resources.filter((r) => !opened.includes(r.url)).length;

  // Moving to the next restaurant changes the page without a reload, so say where we are.
  useEffect(() => { heading.current?.focus(); }, []);

  const decide = useMutation({
    mutationFn: (status: ReviewStatus) => reviewListing(row, status, status === "approved" ? null : status === "pending" ? row.note : note.trim()),
    onMutate: () => onProblem(null),
    onSuccess: (saved, status) => {
      drafts.delete(draftKey);
      onDecided({ id: row.id, name: row.name, status });
      queryClient.setQueryData<DirectoryRow[]>(["admin-directory", row.metro], (old) =>
        old?.map((r) => (r.id === row.id ? saved : r)));
      queryClient.invalidateQueries({ queryKey: ["admin-directory", row.metro] });
      toast({ title: `${row.name}: ${REVIEW_LABELS[status].toLowerCase()}` });
      if (status !== "pending") navigate({ pathname: next ? pathTo(next) : "/admin/directory", search });
    },
    onError: (error) => {
      onProblem(error.message);
      queryClient.invalidateQueries({ queryKey: ["admin-directory", row.metro] });
    },
  });
  const [noteMissing, setNoteMissing] = useState(false);
  const withNote = (status: ReviewStatus) => {
    setNoteMissing(!note.trim());
    if (note.trim()) decide.mutate(status);
    else document.getElementById("review-note")?.focus();
  };

  const hint = unopened > 0
    ? `Open ${listing.resources.length === 1 ? "the source" : "every source"} before you approve. ${unopened} left.`
    : note.trim() ? "You wrote a problem. Choose Needs a fix, or clear the note to approve."
    : mustLook && !looked ? "Tick the box once you have looked for the allergens we did not record."
    : "Approve only if the allergens and wording match what you just read.";
  const canApprove = !unopened && !note.trim() && (looked || !mustLook) && row.in_latest_import && row.status !== "approved";

  return (
    <>
      <p className="mb-2 font-inter text-sm text-muted-foreground">
        {done.left === 0 ? "Nothing is left for you to check" : `${done.left} ${done.left === 1 ? "restaurant" : "restaurants"} left for you to check`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 ref={heading} tabIndex={-1} className="font-poppins text-2xl font-bold text-foreground outline-none md:text-3xl">{row.name}</h1>
        <ReviewBadge state={stateOf(row)} />
      </div>
      <p className="mt-1 font-inter text-muted-foreground">
        {listing.cuisine} · {BUSINESS_TYPES[listing.businessType]} · <OutLink href={listing.website}>Website</OutLink>
      </p>

      {row.status === "pending" && shortReasons(row) && (
        <div className="mt-4 font-inter text-sm text-foreground">
          <p className="font-medium">Why this needs you</p>
          <ul className="mt-1 list-disc pl-5">
            {(row.review_reasons ?? []).map((r) => <li key={r}>{REASONS[r as Reason] ?? r}</li>)}
            {row.review_reasons?.length === 0 && <li>{shortReasons(row)}.</li>}
            {row.review_reasons === null && <li>It has not been through the automatic checks yet. Import the newest file.</li>}
          </ul>
        </div>
      )}
      {!addressesConfirmed(listing) && <Notice>Some addresses are not confirmed on the restaurant's own website yet, so it will not be published.</Notice>}
      {row.approval_lapsed && row.status === "pending" && (
        <Notice>You approved this before, but its details have changed since. It will not be published until you approve it again.</Notice>
      )}
      {!row.in_latest_import && <Notice>This restaurant is not in the latest import, so it will not be published.</Notice>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          {listing.resources.map((r) => (
            <Source key={r.url} resource={r} evidence={row.evidence[r.url]} opened={opened.includes(r.url)}
              onOpen={() => setOpened((o) => (o.includes(r.url) ? o : [...o, r.url]))} />
          ))}

          <Card>
            <CardContent className="p-5">
              <h2 className="font-poppins text-lg font-semibold text-foreground">
                {listing.locations.length === 1 ? "Address" : `${listing.locations.length} addresses`}
              </h2>
              <Addresses locations={listing.locations.slice(0, 5)} />
              {listing.locations.length > 5 && (
                <details>
                  <summary className="cursor-pointer py-2 font-inter text-sm font-medium text-foreground">
                    Show {listing.locations.length - 5} more
                  </summary>
                  <Addresses locations={listing.locations.slice(5)} />
                </details>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0">
          <Card className="lg:sticky lg:top-28">
            <CardContent className="space-y-4 p-5">
              <h2 className="font-poppins text-lg font-semibold text-foreground">Your decision</h2>
              <p id="approve-hint" className="font-inter text-sm text-muted-foreground">
                {row.status === "approved" ? "You approved this restaurant." : hint}
              </p>
              {mustLook && row.status !== "approved" && (
                <div className="flex items-start gap-3">
                  <Checkbox id="looked" className="mt-0.5" checked={looked} disabled={unopened > 0} onCheckedChange={(v) => setLooked(v === true)} />
                  <Label htmlFor="looked" className="font-inter text-sm font-normal leading-snug">I looked for the allergens that are not recorded, and none of them is in the source</Label>
                </div>
              )}
              <Button className="w-full" aria-describedby="approve-hint" disabled={!canApprove || decide.isPending} onClick={() => decide.mutate("approved")}>
                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />Approve
              </Button>

              {row.note && (
                <p className="break-words font-inter text-sm text-muted-foreground">Your last note: <span className="text-foreground">{row.note}</span></p>
              )}
              <div className="space-y-2">
                <Label htmlFor="review-note">What is wrong?</Label>
                <Textarea id="review-note" rows={3} maxLength={2000} value={note} aria-invalid={noteMissing} aria-describedby={noteMissing ? "note-missing" : undefined}
                  onChange={(e) => { setNote(e.target.value); setNoteMissing(false); }} />
                {noteMissing && <p id="note-missing" role="alert" className="font-inter text-sm font-medium text-destructive">Write what is wrong first.</p>}
              </div>
              <Button variant="outline" className="w-full" disabled={decide.isPending} onClick={() => withNote("needs_fix")}>Needs a fix</Button>
              <Button variant="outline" className="w-full" disabled={decide.isPending} onClick={() => withNote("rejected")}>Leave out of the directory</Button>
              {row.status !== "pending" && (
                <Button variant="ghost" className="w-full" disabled={decide.isPending} onClick={() => decide.mutate("pending")}>Put back in the review list</Button>
              )}
              {problem && <p role="alert" className="font-inter text-sm font-medium text-destructive">{problem}</p>}
              {next && (
                <Button asChild variant="ghost" className="h-auto w-full whitespace-normal">
                  <Link to={{ pathname: pathTo(next), search }}>Skip to {next.name}<ArrowRight className="ml-1.5 h-4 w-4 shrink-0" aria-hidden="true" /></Link>
                </Button>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}

function Source({ resource: r, evidence, opened, onOpen }: {
  resource: PublicResource; evidence?: Evidence; opened: boolean; onOpen: () => void;
}) {
  const { recorded, notRecorded, unread } = allergenCheck(r);
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-poppins text-lg font-semibold text-foreground">{RESOURCE_TYPES[r.type].badge}</h2>
            <p className="font-inter text-sm text-muted-foreground">
              {[r.scope, r.sourceDate && `Dated ${r.sourceDate}`, r.format, `Link checked ${r.checkedAt.slice(0, 10)}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          {isWebLink(r.url) && (
            <Button asChild variant={opened ? "outline" : "default"}>
              <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={onOpen} onAuxClick={(e) => { if (e.button === 1) onOpen(); }}>
                {opened ? "Open again" : "Open source"}<ExternalLink className="ml-1.5 h-4 w-4" aria-hidden="true" />
                <span className="sr-only"> (new tab)</span>
              </a>
            </Button>
          )}
        </div>

        <dl className="space-y-3 font-inter text-sm">
          <Fact term="Allergens we recorded">{recorded.length ? recorded.join(", ") : unread ? "Not read. Visitors are told to open it and check. Make sure it opens and lists allergens." : "None"}</Fact>
          {notRecorded.length > 0 && (
            <Fact term="Not recorded. Check that the source does not mention:">
              {notRecorded.join(", ")}
              {r.allergensNamed.includes("nuts") && <span className="block text-sm text-muted-foreground">The source says "nuts" without naming peanuts or tree nuts.</span>}
            </Fact>
          )}
          {r.quote && <Fact term="Words to find in the source">“{r.quote}”</Fact>}
          {evidence?.crossContact && <Fact term="Cross-contact wording to find">“{evidence.crossContact}”</Fact>}
          {r.cardQuote && <Fact term="Quote visitors will see on the card">“{r.cardQuote}”</Fact>}
          <Fact term="Link text visitors will see">{r.action}</Fact>
          {r.provider && <Fact term="Visitors are told this is hosted by">{r.provider}, not the restaurant</Fact>}
          <Fact term="Our summary">{r.summary}</Fact>
          {r.gap && <Fact term="What we say is missing or unclear">{r.gap}</Fact>}
          {r.ownClaim && <Fact term="Shown as the restaurant's own claim">Yes. Check that the restaurant really says it.</Fact>}
          {evidence?.readByEye && <Fact term="Read by eye">This source is a picture or a tool our checker cannot read. It was last read on {evidence.readByEye}.</Fact>}
        </dl>
      </CardContent>
    </Card>
  );
}

const Addresses = ({ locations }: { locations: PublicLocation[] }) => (
  <ul className="mt-3 divide-y divide-border font-inter text-sm">
    {locations.map((l) => (
      <li key={l.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
        <span className="text-foreground">{[l.street, l.city, l.zip].filter(Boolean).join(", ")}</span>
        <span className="text-muted-foreground">
          {l.addressFrom === "restaurant website" ? "From the restaurant's website" : `From ${l.addressFrom}. Not confirmed by the restaurant.`}
        </span>
      </li>
    ))}
  </ul>
);

const Fact = ({ term, children }: { term: string; children: ReactNode }) => (
  <div>
    <dt className="text-muted-foreground">{term}</dt>
    <dd className="break-words text-base text-foreground">{children}</dd>
  </div>
);

const Notice = ({ children }: { children: ReactNode }) => (
  <div className="mt-6 flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 font-inter text-sm text-foreground">
    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-foreground" aria-hidden="true" />
    <p>{children}</p>
  </div>
);

const OutLink = ({ href, children }: { href: string; children: ReactNode }) =>
  isWebLink(href)
    ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-primary">{children}<span className="sr-only"> (new tab)</span></a>
    : <>{children}</>;

const DirectoryDetail = () => <AdminGate><DetailInner /></AdminGate>;

export default DirectoryDetail;
