import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, ArrowLeft, Info } from "lucide-react";
import { FREE_EXAM_TRIAL_LIMIT, LIFETIME_PRO_PRICE_NGN } from "@/lib/accessPolicy";

const AdminSettings = () => {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/admin"><ArrowLeft className="h-4 w-4" /></Link>
          <Shield className="h-5 w-5 text-primary" />
          <span className="font-bold text-sm">System Settings</span>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Active pricing & access policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <span className="text-sm text-muted-foreground">Lifetime subscription price</span>
              <span className="text-sm font-semibold">₦{LIFETIME_PRO_PRICE_NGN.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <span className="text-sm text-muted-foreground">Free exam sessions per account</span>
              <span className="text-sm font-semibold">{FREE_EXAM_TRIAL_LIMIT}</span>
            </div>
            <div className="flex gap-2 rounded-lg border border-primary/20 bg-primary/[0.04] p-3 text-xs leading-5 text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>These values are enforced by the payment and exam services. They are shown here for reference and cannot be changed from this page.</p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default AdminSettings;
