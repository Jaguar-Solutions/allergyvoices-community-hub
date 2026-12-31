import { useEffect, useMemo, useRef, useState } from "react";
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
  approvedListings, isLocal, isMetro, METROS, parseImportFile, progress, REVIEW_LABELS, searchable, type DirectoryRow, type ReviewStatus,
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
  const group = params.get("group") ?? "local";
  const status = params.get("status") ?? ANY;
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
  const inGroup = useMemo(
    () => rows.filter((r) => group === ANY || isLocal(r) === (group === "local")),
    [rows, group],
  );
  const shown = useMemo(() => {
    const q = searchable(query.trim());
    return inGroup
      .filter((r) => (status === ANY || r.status === status) && searchable(r.name).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [inGroup, status, query]);
  const done = progress(inGroup);
  const approved = useMemo(() => approvedListings(rows), [rows]);

  const lapsed = rows.filter((r) => r.approval_lapsed && r.status === "pending" && r.in_latest_import).length;

  // Coming back from a restaurant returns to its row. After RouteScroll, which runs first.
  const ready = rows.length > 0;
  useEffect(() => {
    const id = lastViewed.id;
    if (!ready || !id) return;
    lastViewed.id = null;
    const timer = window.setTimeout(() => {
      const link = document.getElementById(`listing-${id}`);
      link?.scrollIntoView({ block: "center", behavior: "instant" });
      link?.focus({ preventScroll: true });
    });
    return () => window.clearTimeout(timer);
  }, [ready]);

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
                Compare each restaurant with its own source, then approve it or say what is wrong. Nothing here is public.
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
                disabled={!approved.length}
                onClick={() => downloadJson(`${metro}.json`, { metro, exportedAt: new Date().toISOString(), listings: approved })}
              >
                <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Download approved ({approved.length})
              </Button>
            </div>
          </div>

          {importError && <p role="alert" className="mt-4 font-inter text-sm font-medium text-destructive">{importError}</p>}

          {lapsed > 0 && (
            <p className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-4 font-inter text-sm text-foreground">
              {lapsed === 1 ? "1 approval was" : `${lapsed} approvals were`} withdrawn because the details changed. The approved file leaves {lapsed === 1 ? "it" : "them"} out until you review {lapsed === 1 ? "it" : "them"} again.
            </p>
          )}

          {rows.length > 0 && (
            <div className="mt-6">
              <p className="font-inter text-sm text-foreground" id="review-progress">
                <strong>{done.decided} of {done.total}</strong> reviewed, {done.approved} approved
              </p>
              <Progress className="mt-2 h-2 border border-border bg-background" aria-labelledby="review-progress" value={done.total ? (done.decided / done.total) * 100 : 0} />
            </div>
          )}

          <div className="mt-6 grid gap-4 rounded-2xl border border-border bg-background-subtle p-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="directory-search">Name</Label>
              <Input id="directory-search" type="search" value={query} onChange={(e) => set("q", e.target.value)} />
            </div>
            <Choice id="directory-metro" label="Metro area" value={metro} onChange={(v) => set("metro", v)} options={METROS} />
            <Choice id="directory-group" label="Kind" value={group} onChange={(v) => set("group", v)}
              options={{ local: "Local and regional", national: "National chains", [ANY]: "All" }} />
            <Choice id="directory-status" label="Review" value={status} onChange={(v) => set("status", v)}
              options={{ [ANY]: "Any", ...REVIEW_LABELS }} />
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
                      <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">No restaurants match these filters.</TableCell>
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
  const remark = !row.in_latest_import ? "Not in the latest import, so it will not be published."
    : row.approval_lapsed ? "Details changed since you approved it." : row.note;
  return (
    <TableRow>
      <TableCell>
        <Link id={`listing-${row.id}`} to={{ pathname: `/admin/directory/${row.metro}/${row.id}`, search }} className="font-poppins font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline">
          {row.name}
        </Link>
        {remark && <p className="mt-1 max-w-md break-words text-sm text-muted-foreground">{remark}</p>}
      </TableCell>
      <TableCell><ReviewBadge status={row.status as ReviewStatus} /></TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground">{BUSINESS_TYPES[row.business_type as BusinessType] ?? row.business_type}</TableCell>
      <TableCell className="text-muted-foreground">{row.listing.locations.length}</TableCell>
    </TableRow>
  );
}

const Directory = () => <AdminGate><DirectoryInner /></AdminGate>;

export default Directory;
