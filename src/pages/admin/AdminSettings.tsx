import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Shield, CreditCard, GraduationCap, Info } from "lucide-react";

const AdminSettings = () => {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/admin" aria-label="Back to admin" className="rounded-md p-1 hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <Shield className="h-5 w-5 text-primary" />
          <span className="font-bold text-sm">Platform Settings</span>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <div>
          <h1 className="text-lg font-bold">Platform configuration</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            These are the values currently enforced by the payment and exam services.
          </p>
        </div>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CreditCard className="h-4 w-4 text-primary" />
              Subscription
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Lifetime access price</p>
              <p className="mt-1 text-xs text-muted-foreground">Amount requested by the Paystack initialization service</p>
            </div>
            <p className="text-xl font-bold tabular-nums">₦2,500</p>
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <GraduationCap className="h-4 w-4 text-primary" />
              Free exam access
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Free attempts for unsubscribed students</p>
              <p className="mt-1 text-xs text-muted-foreground">Enforced by the server-side trial consumption function</p>
            </div>
            <p className="text-xl font-bold tabular-nums">3</p>
          </CardContent>
        </Card>

        <div role="note" className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-4">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-xs leading-5 text-muted-foreground">
            These values are displayed for transparency and are not editable here. Changing them safely requires coordinated updates to the server-side payment and exam rules. This page does not claim to save settings that the application cannot persist.
          </p>
        </div>
      </main>
    </div>
  );
};

export default AdminSettings;
