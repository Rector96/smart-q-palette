import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, ClipboardList, RefreshCw, ShieldCheck, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAdmin } from "@/hooks/useAdmin";

interface AuditEntry {
  id: string;
  actor_user_id: string | null;
  target_user_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

const labels: Record<string, string> = {
  "user.subscription_changed": "Subscription access changed",
  "user.trials_reset": "Trial counter reset",
  manual_payment_verified: "Manual payment verified",
  support_agent_granted: "Customer-care access granted",
  support_agent_revoked: "Customer-care access removed",
  "user.personal_data_anonymized": "Student personal data anonymized",
};

const AdminAuditLog = () => {
  const { isAdmin, loading: adminLoading } = useAdmin();
  const { toast } = useToast();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("admin_audit_logs")
      .select("id, actor_user_id, target_user_id, action, details, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      toast({ title: "Could not load audit history", description: error.message, variant: "destructive" });
      setRows([]);
    } else {
      setRows((data || []) as AuditEntry[]);
    }
    setLoading(false);
  };

  useEffect(() => { if (!adminLoading && isAdmin) void load(); }, [adminLoading, isAdmin]);

  if (adminLoading) return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying administrator access…</div>;
  if (!isAdmin) return <div className="mx-auto max-w-xl p-8 text-center text-sm">Administrator access required.</div>;

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 sm:px-6">
          <Link to="/admin" className="rounded-lg p-2 hover:bg-muted" aria-label="Back to admin"><ArrowLeft className="h-4 w-4" /></Link>
          <div className="rounded-lg bg-primary/10 p-2 text-primary"><ShieldCheck className="h-4 w-4" /></div>
          <div className="min-w-0"><h1 className="text-sm font-bold">Administrator audit history</h1><p className="text-xs text-muted-foreground">A read-only record of sensitive account and payment actions</p></div>
          <Button className="ml-auto" size="sm" variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={"mr-2 h-3.5 w-3.5 " + (loading ? "animate-spin" : "")} /> Refresh</Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] space-y-4 px-4 py-5 sm:px-6 sm:py-7">
        <Card><CardContent className="flex items-start gap-3 p-4 sm:p-5"><ClipboardList className="mt-0.5 h-5 w-5 text-primary" /><div><p className="text-sm font-semibold">Administrative activity</p><p className="mt-1 text-sm leading-5 text-muted-foreground">Showing the latest 100 recorded actions. Actor and target IDs are displayed as shortened identifiers to avoid exposing unnecessary personal information. This page does not allow records to be edited or deleted.</p></div><Badge className="ml-auto" variant="secondary">{rows.length} records</Badge></CardContent></Card>
        <Card className="overflow-hidden"><CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Action</TableHead><TableHead>Administrator ID</TableHead><TableHead>Target ID</TableHead><TableHead>Details</TableHead><TableHead>Date & time</TableHead></TableRow></TableHeader>
              <TableBody>
                {rows.map((row) => <TableRow key={row.id}>
                  <TableCell className="min-w-[190px] text-sm font-semibold">{labels[row.action] || row.action.replaceAll(".", " ")}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {row.actor_user_id
                      ? <span className="font-mono">{row.actor_user_id.slice(0, 8)}…</span>
                      : <Badge variant="secondary">System</Badge>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[11px]">{row.target_user_id ? row.target_user_id.slice(0, 8) + "…" : "—"}</TableCell>
                  <TableCell className="min-w-[180px] max-w-[300px] text-sm text-muted-foreground"><pre className="whitespace-pre-wrap break-words font-sans">{JSON.stringify(row.details || {})}</pre></TableCell>
                  <TableCell className="min-w-[150px] whitespace-nowrap text-sm text-muted-foreground">{new Date(row.created_at).toLocaleString()}</TableCell>
                </TableRow>)}
                {!loading && rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No audit records are available yet. Actions will appear here when recorded.</TableCell></TableRow>}
                {loading && <TableRow><TableCell colSpan={5} className="py-12 text-center text-xs text-muted-foreground">Loading audit history…</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </CardContent></Card>
      </main>
    </div>
  );
};

export default AdminAuditLog;
