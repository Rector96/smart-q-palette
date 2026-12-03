import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

const AccountSettings = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sendingReset, setSendingReset] = useState(false);

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) {
        toast({ title: "Could not send reset link", description: error.message, variant: "destructive" });
        return;
      }
      toast({ title: "Password reset email sent", description: "Check your inbox for the secure password reset link." });
    } catch (error) {
      toast({
        title: "Password reset failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSendingReset(false);
    }
  };

  const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Student";

  return (
    <main className="min-h-[100dvh] bg-[#f4f7fb] px-4 pb-8 pt-4 sm:px-6 sm:pt-6 lg:px-8">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-5 flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Back to profile" className="h-11 w-11 shrink-0 rounded-full" onClick={() => navigate("/profile")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[#171b2d] sm:text-2xl" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Account Settings</h1>
            <p className="text-sm text-[#7b8494]">Manage your sign-in details and account security.</p>
          </div>
        </header>

        <Card className="mb-4 overflow-hidden rounded-2xl border-white bg-white shadow-[0_5px_18px_rgba(27,39,61,0.06)]">
          <CardContent className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-700">
                <UserRound className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold text-[#171b2d]">Account information</h2>
                <p className="text-xs text-[#7b8494]">Your registered sign-in identity</p>
              </div>
            </div>
            <div className="space-y-3">
              <div className="rounded-xl bg-[#f7f8fb] p-3">
                <p className="mb-1 text-xs font-medium text-[#7b8494]">Full name</p>
                <p className="break-words text-sm font-semibold text-[#252b3a]">{displayName}</p>
              </div>
              <div className="rounded-xl bg-[#f7f8fb] p-3">
                <p className="mb-1 text-xs font-medium text-[#7b8494]">Email address</p>
                <p className="break-all text-sm font-semibold text-[#252b3a]">{user?.email || "No email available"}</p>
              </div>
              <Button variant="outline" className="h-11 w-full rounded-xl" onClick={() => navigate("/profile")}>
                Edit profile details
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden rounded-2xl border-white bg-white shadow-[0_5px_18px_rgba(27,39,61,0.06)]">
          <CardContent className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold text-[#171b2d]">Security</h2>
                <p className="text-xs text-[#7b8494]">Keep your account protected</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-[#edf0f5] p-3">
              <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#7b8494]" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#252b3a]">Password reset</p>
                <p className="mt-1 text-xs leading-5 text-[#7b8494]">We’ll send a secure password reset link to your registered email address.</p>
                <Button className="mt-3 h-11 w-full rounded-xl sm:w-auto" onClick={() => void handlePasswordReset()} disabled={sendingReset || !user?.email}>
                  <KeyRound className="mr-2 h-4 w-4" />
                  {sendingReset ? "Sending..." : "Send password reset link"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};

export default AccountSettings;
