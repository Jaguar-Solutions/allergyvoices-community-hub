import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, Upload } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Container, PageLayout, Section } from "@/components/layout";
import { AdminGate } from "@/components/admin/AdminGate";
import { ReviewBadge } from "@/components/admin/ReviewBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { BUSINESS_TYPES, type BusinessType } from "@/program/directory";
import { fetchDirectory, importDirectory } from "@/program/directory-api";
import { lastViewed } from "@/program/directory-session";
import {
  isMetro, METROS, parseImportFile, progress, publishable, publishBlocker, searchable, shortReasons, stateOf, STATE_LABELS, type DirectoryRow, type ListingState,
} from "@/program/directory-review";

const ANY = "any";
const FIRST_METRO = Object.keys(METROS)[0];

function downloadJson(filename: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function DirectoryInner() {
  // Filters live in the address, so the Back button returns to the same list.
  const [params, setParams] = useSearchParams();
  const asked = params.get("metro") ?? FIRST_METRO;
  const metro = isMetro(asked) ? asked : FIRST_METRO;
  const show = params.get("show") ?? "needs_you";
  const query = params.get("q") ?? "";
  const set = (name: string, value: string) =>
    setParams((p) => { p.set(name, value); return p; }, { replace: true });

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-directory", metro],
    queryFn: () => fetchDirectory(metro),
  });
  const rows = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => {
    const q = searchable(query.trim());
    return rows
      .filter((r) => (show === ANY || stateOf(r) === show) && searchable(r.name).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, show, query]);
  const done = progress(rows);
  const ready = useMemo(() => publishable(rows), [rows]);
  const blocker = rows.length ? publishBlocker(rows) : null;

  const showOptions = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of rows) totals.set(stateOf(r), (totals.get(stateOf(r)) ?? 0) + 1);
    const label = (text: string, n: number) => (rows.length ? `${text} (${n})` : text);
    return {
      ...Object.fromEntries(Object.entries(STATE_LABELS).map(([key, text]) => [key, label(text, totals.get(key as ListingState) ?? 0)])),
      [ANY]: label("All restaurants", rows.length),
    };
  }, [rows]);

  const lapsed = rows.filter((r) => r.approval_lapsed && r.status === "pending" && r.in_latest_import).length;

  // Coming back from a restaurant returns to its row. After RouteScroll, which runs first.
  const loaded = rows.length > 0;
  useEffect(() => {
    const id = lastViewed.id;
    if (!loaded || !id) return;
    lastViewed.id = null;
    const timer = window.setTimeout(() => {
      const link = document.getElementById(`listing-${id}`);
      link?.scrollIntoView({ block: "center", behavior: "instant" });
      link?.focus({ preventScroll: true });
    });
    return () => window.clearTimeout(timer);
  }, [loaded]);

  const importMutation = useMutation({
    mutationFn: async (chosen: File) => {
      const file = parseImportFile(await chosen.text());
      return { metro: file.metro, result: await importDirectory(file) };
    },
    onMutate: () => setImportError(null),
    onSuccess: ({ metro: imported, result }) => {
      toast({
        title: `Imported ${result.total} restaurants`,
        description: `${result.added} new, ${result.changed} changed and back to review, ${result.missing} no longer in the file.`,
      });
      set("metro", imported);
      queryClient.invalidateQueries({ queryKey: ["admin-directory"] });
    },
    onError: (error) => setImportError(error instanceof Error ? error.message : "The file could not be imported."),
  });

  return (
    <PageLayout>
      <SEOHead title="Researched restaurants" description="Admin dashboard" noindex />
      <Section className="pt-28 md:pt-32" spacing="sm">
        <Container width="wide">
          <Button asChild variant="ghost" size="sm" className="mb-6">
            <Link to="/admin"><ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />Restaurant submissions</Link>
          </Button>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-poppins text-2xl font-bold text-foreground md:text-3xl">Researched restaurants</h1>
              <p className="mt-1 max-w-2xl font-inter text-muted-foreground">
                Automatic checks cover most restaurants. You only check the ones they cannot settle, and a random few. Nothing here is public until the downloaded file is added to the website.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = "";
                  if (chosen) importMutation.mutate(chosen);
                }}
              />
              <Button variant="outline" disabled={importMutation.isPending} onClick={() => fileInput.current?.click()}>
                <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {importMutation.isPending ? "Importing…" : "Import file"}
              </Button>
              <Button
                variant="outline"
                disabled={!rows.length || blocker !== null}
                aria-describedby={blocker ? "download-blocker" : undefined}
                onClick={() => downloadJson(`${metro}.json`, { metro, exportedAt: new Date().toISOString(), listings: ready })}
              >
                <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Download for the website ({ready.length})
              </Button>
            </div>
          </div>

          {importError && <p role="alert" className="mt-4 font-inter text-sm font-medium text-destructive">{importError}</p>}

          {lapsed > 0 && (
            <p className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-4 font-inter text-sm text-foreground">
              {lapsed === 1 ? "1 approval was" : `${lapsed} approvals were`} withdrawn because the details changed. The website file leaves {lapsed === 1 ? "it" : "them"} out until you review {lapsed === 1 ? "it" : "them"} again.
            </p>
          )}

          {rows.length > 0 && (
            <div className="mt-6">
              <p className="font-inter text-sm text-foreground" id="review-progress">
                <strong>Random checks: {done.randomDone} of {done.random} done.</strong> All of them must be done before you can download.
              </p>
              <Progress className="mt-2 h-2 border border-border bg-background" aria-labelledby="review-progress" value={done.random ? (done.randomDone / done.random) * 100 : 0} />
              {blocker && (
                <p id="download-blocker" className="mt-2 font-inter text-sm font-medium text-foreground">
                  {blocker.text}{" "}
                  {blocker.rows.map((r, i) => (
                    <Fragment key={r.id}>
                      {i > 0 && ", "}
                      <Link to={{ pathname: `/admin/directory/${r.metro}/${r.id}`, search: params.toString() }} className="underline underline-offset-4 hover:text-primary">{r.name}</Link>
                    </Fragment>
                  ))}
                </p>
              )}
              <p className="mt-2 font-inter text-sm text-foreground">
                <strong>Other restaurants: {done.others} waiting for you.</strong>{done.others > 0 && " Each stays off the website until you approve it."}
              </p>
            </div>
          )}

          <div className="mt-6 grid gap-4 rounded-2xl border border-border bg-background-subtle p-5 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="directory-search">Name</Label>
              <Input id="directory-search" type="search" value={query} onChange={(e) => set("q", e.target.value)} />
            </div>
            <Choice id="directory-metro" label="Metro area" value={metro} onChange={(v) => set("metro", v)} options={METROS} />
            <Choice id="directory-show" label="Show" value={show} onChange={(v) => set("show", v)}
              options={showOptions} />
          </div>

          {isLoading && <div className="flex justify-center py-16"><LoadingSpinner /></div>}
          {isError && (
            <p role="alert" className="py-16 text-center font-inter text-muted-foreground">
              Could not load the restaurants. Check your connection and reload the page.
            </p>
          )}
          {!isLoading && !isError && rows.length === 0 && (
            <p className="py-16 text-center font-inter text-muted-foreground">
              No restaurants for {METROS[metro]} yet. Choose Import file to add them.
            </p>
          )}
          {rows.length > 0 && (
            <p role="status" className="mt-6 font-inter text-sm text-muted-foreground">
              {shown.length} {shown.length === 1 ? "restaurant" : "restaurants"} shown
            </p>
          )}
          {rows.length > 0 && (
            <div className="mt-2 overflow-x-auto rounded-2xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Restaurant</TableHead>
                    <TableHead>Review</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Addresses</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((row) => <ListingRow key={row.id} row={row} search={params.toString()} />)}
                  {shown.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">{show === "needs_you" && !query ? "Nothing needs you right now." : "No restaurants match these filters."}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </Container>
      </Section>
    </PageLayout>
  );
}

function Choice({ id, label, value, onChange, options }: {
  id: string; label: string; value: string; onChange: (value: string) => void; options: Record<string, string>;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function ListingRow({ row, search }: { row: DirectoryRow; search: string }) {
  const state = stateOf(row);
  const remark = [state === "needs_you" && shortReasons(row), row.note && `Your note: ${row.note}`].filter(Boolean).join(". ");
  return (
    <TableRow>
      <TableCell>
        <Link id={`listing-${row.id}`} to={{ pathname: `/admin/directory/${row.metro}/${row.id}`, search }} className="font-poppins font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline">
          {row.name}
        </Link>
        {remark && <p className="mt-1 max-w-md break-words text-sm text-muted-foreground">{remark}</p>}
      </TableCell>
      <TableCell><ReviewBadge state={state} /></TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground">{BUSINESS_TYPES[row.business_type as BusinessType] ?? row.business_type}</TableCell>
      <TableCell className="text-muted-foreground">{row.listing.locations.length}</TableCell>
    </TableRow>
  );
}

const Directory = () => <AdminGate><DirectoryInner /></AdminGate>;

export default Directory;
