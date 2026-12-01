import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ExternalLink, FileUp, Loader2, Users, Dog, AlertTriangle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { MAX_IMPORT_ROWS, readClientFile, type ReadResult } from "@shared/clientImport";
import { MIGRATION_GUIDES } from "@shared/migrationGuides";

/**
 * Bringing a salon's clients and pets across from MoeGo or a spreadsheet.
 * Rules: shared/clientImport.ts. Read the file, preview what it would do
 * against the salon's own records, then import. Running the same file
 * again adds nothing new.
 */
type Source = "moego" | "spreadsheet";

const ACTION_LABEL = { create: "New", match: "Already here", skip: "Skipped" } as const;
const ACTION_STYLE = {
  create: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  match: "bg-muted text-muted-foreground",
  skip: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
} as const;

export default function Migration() {
  const [source, setSource] = useState<Source>("moego");
  const [fileName, setFileName] = useState("");
  const [read, setRead] = useState<ReadResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const preview = trpc.clientImport.preview.useMutation({ onError: (e) => toast.error(e.message) });
  const commit = trpc.clientImport.commit.useMutation({
    onSuccess: (r) => {
      toast.success(`Imported ${r.createdClients} clients and ${r.createdPets} pets`);
      if (read) preview.mutate({ format: read.format, rows: read.clients });
    },
    onError: (e) => toast.error(e.message),
  });

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) {
      toast.error("Save the file as CSV first", { description: "In Excel or Numbers: File → Save As → CSV." });
      return;
    }
    setFileName(file.name);
    commit.reset();
    const result = readClientFile(await file.text());
    setRead(result);
    if (result.clients.length > MAX_IMPORT_ROWS) {
      toast.error(`That file has ${result.clients.length} clients; the most at once is ${MAX_IMPORT_ROWS}. Split it in two.`);
      return;
    }
    if (result.clients.length) preview.mutate({ format: result.format, rows: result.clients });
  };

  const guide = MIGRATION_GUIDES[source];
  const plan = preview.data;
  const nothingToDo = plan && plan.counts.newClients === 0 && plan.counts.newPets === 0;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bring your clients across</h1>
          <p className="text-sm text-muted-foreground">
            Your clients and their pets, from MoeGo or a spreadsheet. You see exactly what will happen before anything is added,
            and importing the same file twice adds nothing new.
          </p>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">1. Get the file</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex gap-2">
              {(["moego", "spreadsheet"] as const).map((s) => (
                <Button key={s} size="sm" variant={source === s ? "default" : "outline"} onClick={() => setSource(s)}>
                  {s === "moego" ? "From MoeGo" : "From a spreadsheet"}
                </Button>
              ))}
            </div>
            <ol className="list-decimal space-y-1 pl-5">
              {guide.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            {guide.note && <p className="text-xs text-muted-foreground">{guide.note}</p>}
            {guide.source && (
              <a href={guide.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                MoeGo's help article <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">2. Upload it</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={onFile} />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={preview.isPending || commit.isPending}>
              <FileUp className="mr-2 h-4 w-4" /> {fileName ? "Choose another file" : "Choose the CSV file"}
            </Button>
            {fileName && read && (
              <p className="text-muted-foreground">
                <strong className="text-foreground">{fileName}</strong>: {read.clients.length} clients read
                {read.format === "moego" ? ", recognised as a MoeGo export" : ""}.
              </p>
            )}
            {read && read.problems.length > 0 && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="mb-1 flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> {read.problems.length} line{read.problems.length === 1 ? "" : "s"} could not be read</p>
                <ul className="space-y-0.5">
                  {read.problems.slice(0, 10).map((p) => <li key={p.line}>Line {p.line}: {p.reason}</li>)}
                  {read.problems.length > 10 && <li>…and {read.problems.length - 10} more.</li>}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {(preview.isPending || plan) && (
          <Card>
            <CardHeader><CardTitle className="text-base">3. Check and import</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              {preview.isPending && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking against your clients…</p>}
              {plan && (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat icon={<Users className="h-4 w-4" />} label="New clients" value={plan.counts.newClients} />
                    <Stat icon={<Dog className="h-4 w-4" />} label="New pets" value={plan.counts.newPets} />
                    <Stat icon={<CheckCircle2 className="h-4 w-4" />} label="Already here" value={plan.counts.matchedClients} />
                    <Stat icon={<AlertTriangle className="h-4 w-4" />} label="Skipped" value={plan.counts.skipped} />
                  </div>
                  <div className="max-h-96 overflow-auto rounded-md border">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted text-left">
                        <tr><th className="p-2">Line</th><th className="p-2">Client</th><th className="p-2">What happens</th><th className="p-2">Pets added</th></tr>
                      </thead>
                      <tbody>
                        {plan.items.map((i) => (
                          <tr key={i.line} className="border-t align-top">
                            <td className="p-2 text-muted-foreground">{i.line}</td>
                            <td className="p-2 font-medium">{i.name}</td>
                            <td className="p-2">
                              <Badge className={ACTION_STYLE[i.action]} variant="secondary">{ACTION_LABEL[i.action]}</Badge>
                              {i.matchedBy && <span className="ml-1 text-muted-foreground">by {i.matchedBy}</span>}
                              {i.reason && <div className="mt-1 text-muted-foreground">{i.reason}</div>}
                            </td>
                            <td className="p-2">{i.newPets.join(", ") || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {plan.total > plan.items.length && <p className="p-2 text-xs text-muted-foreground">Showing the first {plan.items.length} of {plan.total}.</p>}
                  </div>
                  {commit.data ? (
                    <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> Done: {commit.data.createdClients} clients and {commit.data.createdPets} pets added.
                    </p>
                  ) : (
                    <Button
                      disabled={!read || nothingToDo || commit.isPending}
                      onClick={() => read && commit.mutate({ format: read.format, rows: read.clients })}
                    >
                      {commit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {nothingToDo ? "Nothing new to import" : `Import ${plan.counts.newClients} clients and ${plan.counts.newPets} pets`}
                    </Button>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Nobody is texted or emailed. Clients who are already here are left as they are; only their missing pets are added.
                    Upcoming appointments are not imported yet.
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon} {label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
