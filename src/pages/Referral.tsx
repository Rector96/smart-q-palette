import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Share2, Wallet, Loader2, Landmark, ArrowDownToLine, CheckCircle2, Coins, Gift, UserPlus, TrendingUp, ArrowLeft, FileText } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import logoImg from "@/assets/logo.png";
import { shareTransactionReceipt } from "@/lib/transactionReceipt";
import ReferralSharePanel from "@/components/ReferralSharePanel";
import "./Referral.css";

type ReferralProfile = {
  referral_code: string;
  withdrawals_blocked?: boolean | null;
  withdrawals_block_reason?: string | null;
};
type WalletRow = {
  pending_balance: number;
  available_balance: number;
  lifetime_earned: number;
  lifetime_paid: number;
  recovery_balance: number;
};
type RewardRow = { id: string; amount: number; status: string; created_at: string; available_at?: string; reversed_at?: string };
type WithdrawalRow = { id: string; bank_account_id: string; amount: number; status: string; requested_at: string; completed_at?: string; reference?: string };
type Bank = { name: string; code: string };
type BankAccount = { id: string; bank_name: string; account_name: string; account_number_masked: string; paystack_recipient_code: string };
type WithdrawalConfirmation = { amount: number; bankName: string; accountName: string; accountNumberMasked: string; reference: string; status: string; testMode: boolean; createdAt: string };

const money = (value: number) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", maximumFractionDigits: 0,
}).format(Number(value) || 0);

const Referral = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [profile, setProfile] = useState<ReferralProfile | null>(null);
  const [wallet, setWallet] = useState<WalletRow>({
    pending_balance: 0,
    available_balance: 0,
    lifetime_earned: 0,
    lifetime_paid: 0,
    recovery_balance: 0,
  });
  const [rewards, setRewards] = useState<RewardRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [referralCount, setReferralCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [testModeEnabled, setTestModeEnabled] = useState(false);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [verifiedAccountName, setVerifiedAccountName] = useState("");
  const [bankBusy, setBankBusy] = useState(false);
  const [showBankSetup, setShowBankSetup] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("1000");
  const [withdrawBankId, setWithdrawBankId] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawalConfirmation, setWithdrawalConfirmation] = useState<WithdrawalConfirmation | null>(null);

  const referralShareUrl = useMemo(() => {
    if (!profile?.referral_code) return "";
    return `${window.location.origin}/r/${encodeURIComponent(profile.referral_code)}`;
  }, [profile?.referral_code]);

  const loadReferralData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(false);
    const [profileResult, walletResult, rewardsResult, withdrawalsResult, countResult, banksResult] = await Promise.all([
      supabase.from("referral_profiles")
        .select("referral_code,withdrawals_blocked,withdrawals_block_reason")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("referral_wallets")
        .select("pending_balance,available_balance,lifetime_earned,lifetime_paid,recovery_balance")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("referral_rewards").select("id,amount,status,created_at,available_at,reversed_at").eq("referrer_user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("referral_withdrawals").select("id,bank_account_id,amount,status,requested_at,completed_at,reference").eq("user_id", user.id).order("requested_at", { ascending: false }).limit(100),
      supabase.from("referral_attributions").select("referred_user_id", { count: "exact", head: true }).eq("referrer_user_id", user.id),
      supabase.from("referral_bank_accounts").select("id,bank_name,account_name,account_number_masked,paystack_recipient_code").eq("user_id", user.id).eq("is_verified", true).order("created_at", { ascending: false }),
    ]);
    const hasError = [profileResult, walletResult, rewardsResult, withdrawalsResult, countResult, banksResult].some((result) => result.error);
    if (hasError) {
      setLoadError(true);
    } else {
      setProfile(profileResult.data);
      if (walletResult.data) setWallet(walletResult.data);
      setRewards(rewardsResult.data || []);
      setWithdrawals(withdrawalsResult.data || []);
      setReferralCount(countResult.count || 0);
      setBankAccounts(banksResult.data || []);
      if (!withdrawBankId && banksResult.data?.[0]?.id) setWithdrawBankId(banksResult.data[0].id);
    }
    setLoading(false);
  }, [user, withdrawBankId]);

  useEffect(() => { void loadReferralData(); }, [loadReferralData]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`referral-financial-updates-${user.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "referral_withdrawals", filter: `user_id=eq.${user.id}` }, (payload) => {
        const updated = payload.new as WithdrawalRow;
        setWithdrawalConfirmation((current) => current && current.reference === updated.reference ? { ...current, status: updated.status, createdAt: updated.completed_at || current.createdAt } : current);
        void loadReferralData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "referral_wallets", filter: `user_id=eq.${user.id}` }, () => { void loadReferralData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "referral_rewards", filter: `referrer_user_id=eq.${user.id}` }, () => { void loadReferralData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "referral_wallet_transactions", filter: `user_id=eq.${user.id}` }, () => { void loadReferralData(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, loadReferralData]);

  useEffect(() => {
    let active = true;
    void supabase.functions.invoke("referral-bank-account", { body: { action: "list_banks" } }).then(({ data, error }) => {
      if (!active) return;
      if (error) {
        console.error("Could not load bank list:", error);
        return;
      }
      setBanks(data?.banks || []);
      setTestModeEnabled(data?.test_mode_enabled === true);
    });
    return () => { active = false; };
  }, []);

  const shareReceipt = async (receipt: { type: string; amount: number; status: string; date: string; reference: string; description?: string }) => {
    try {
      const result = await shareTransactionReceipt({ brand: "ROCKCBT", ...receipt, logoSrc: logoImg });
      if (result === "downloaded") toast({ title: "Receipt image ready", description: "Your ROCKCBT receipt was downloaded. You can now attach it to any social app." });
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast({
        title: "We couldn't prepare your receipt",
        description: "Please try again. If the problem continues, contact ROCKCBT support.",
        variant: "destructive",
      });
    }
  };

  const verifyBank = async () => {
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
      toast({ title: "Check your bank details", description: "Choose a bank and enter the 10-digit account number.", variant: "destructive" });
      return;
    }
    setBankBusy(true);
    setVerifiedAccountName("");
    const { data, error } = await supabase.functions.invoke("referral-bank-account", {
      body: { action: "resolve_account", bank_code: bankCode, account_number: accountNumber },
    });
    setBankBusy(false);
    if (error || !data?.verified) {
      const reason = String(data?.error || "");
      const isNameMismatch = /does not match|name mismatch|registered name/i.test(reason);
      toast({
        title: isNameMismatch ? "This account name doesn't match" : "We couldn't verify this account",
        description: isNameMismatch
          ? "Please use a bank account registered in the same name as your ROCKCBT profile. If you need help, contact our support team."
          : "Please check the bank and 10-digit account number, then try again. If the problem continues, contact support.",
        variant: "destructive",
      });
      return;
    }
    setVerifiedAccountName(data.account_name);
    toast({ title: "Account verified", description: "Confirm the account name before saving." });
  };

  const saveTestBank = async () => {
    setBankBusy(true);
    const { data, error } = await supabase.functions.invoke("referral-bank-account", {
      body: { action: "save_test_account" },
    });
    setBankBusy(false);
    if (error || !data?.saved) {
      toast({
        title: "We couldn't add this bank account",
        description: "Please check the bank details and try again. If the problem continues, contact ROCKCBT support.",
        variant: "destructive",
      });
      return;
    }
    setShowBankSetup(false);
    await loadReferralData();
    toast({
      title: "Test bank account added",
      description: "This is a simulated Paystack test recipient. You can submit a test withdrawal; no real money will be sent.",
    });
  };

  const saveBank = async () => {
    setBankBusy(true);
    const { data, error } = await supabase.functions.invoke("referral-bank-account", {
      body: { action: "save_account", bank_code: bankCode, account_number: accountNumber, bank_name: bankName },
    });
    setBankBusy(false);
    if (error || !data?.saved) {
      toast({
        title: "We couldn't save this bank account",
        description: "Please check the account details and try again. If the problem continues, contact ROCKCBT support.",
        variant: "destructive",
      });
      return;
    }
    setAccountNumber("");
    setVerifiedAccountName("");
    setShowBankSetup(false);
    if (data?.bank_account?.id) setWithdrawBankId(data.bank_account.id);
    setBankCode("");
    setBankName("");
    await loadReferralData();
    toast({ title: "Bank account saved", description: "Your verified account is ready for referral withdrawals." });
  };

  const requestWithdrawal = async () => {
    const amount = Number(withdrawAmount);
    if (withdrawalsBlocked) {
      toast({
        title: "Your withdrawals are temporarily on hold",
        description: "Please contact ROCKCBT support for help with your referral wallet.",
        variant: "destructive",
      });
      return;
    }
    if (!withdrawBankId || !Number.isSafeInteger(amount) || amount < 1000) {
      toast({ title: "Check withdrawal details", description: "Select a saved bank account and enter at least ₦1,000.", variant: "destructive" });
      return;
    }
    if (amount > Number(wallet.available_balance)) {
      toast({ title: "Insufficient balance", description: "Your withdrawal cannot exceed your available balance.", variant: "destructive" });
      return;
    }
    setWithdrawBusy(true);
    const { data, error } = await supabase.functions.invoke("referral-withdraw", {
      body: { amount, bank_account_id: withdrawBankId },
    });
    setWithdrawBusy(false);
    if (data?.pending_reconciliation) {
      toast({
        title: "Your withdrawal is being checked",
        description: "Your request has been received, but the transfer is not yet confirmed. Please don't submit another request. Check your withdrawal history or contact support.",
        variant: "default",
      });
      await loadReferralData();
      return;
    }
    if (error || !data?.accepted) {
      const message = String(data?.error || "");
      const friendlyMessage = /insufficient|balance/i.test(message)
        ? "Your available referral balance may have changed. Refresh your wallet and try again."
        : /verified bank|bank account/i.test(message)
        ? "Please choose a verified bank account in your name."
        : /restricted|blocked/i.test(message)
        ? "Withdrawals are temporarily on hold. Please contact ROCKCBT support."
        : "We couldn't submit your withdrawal. Please check your details and try again. If the problem continues, contact support.";
      toast({
        title: "We couldn't submit your withdrawal",
        description: friendlyMessage,
        variant: "destructive",
      });
      await loadReferralData();
      return;
    }
    const selectedBank = bankAccounts.find((account) => account.id === withdrawBankId);
    setWithdrawalConfirmation({
      amount,
      bankName: data?.bank?.bank_name || selectedBank?.bank_name || "Saved bank account",
      accountName: data?.bank?.account_name || selectedBank?.account_name || "Verified account holder",
      accountNumberMasked: data?.bank?.account_number_masked || selectedBank?.account_number_masked || "",
      reference: data?.reference || "",
      status: data?.status || "processing",
      testMode: data?.test_mode === true,
      createdAt: new Date().toISOString(),
    });
    setWithdrawAmount("1000");
    await loadReferralData();
  };

  const withdrawalsBlocked = profile?.withdrawals_blocked === true;
  const recoveryBalance = Number(wallet.recovery_balance) || 0;
  const minimumProgress = Math.min(100, (Number(wallet.available_balance) / 1000) * 100);
  const enteredWithdrawalAmount = Number(withdrawAmount);
  const withdrawalAmountError = withdrawAmount.trim() === "" ? "Enter the amount you want to withdraw." : !Number.isSafeInteger(enteredWithdrawalAmount) || enteredWithdrawalAmount <= 0 ? "Enter a valid whole-naira amount." : enteredWithdrawalAmount < 1000 ? "Minimum withdrawal is ₦1,000." : enteredWithdrawalAmount > Number(wallet.available_balance) ? `You only have ${money(wallet.available_balance)} available to withdraw.` : "";
  const withdrawalStatusLabel = (status: string) => status === "otp" ? "Contact support" : status === "processing" || status === "queued" || status === "pending" ? "Processing payout" : status === "success" ? "Successful" : status === "failed" ? "Failed — balance returned" : status === "reversed" ? "Reversed — balance returned" : status;
  const latestOpenWithdrawal = withdrawals.find((item) => ["otp", "processing", "queued"].includes(item.status));
  const latestWithdrawalBank = latestOpenWithdrawal ? bankAccounts.find((account) => account.id === latestOpenWithdrawal.bank_account_id) : null;

  return (
    <div className="min-h-[100dvh] bg-[#f4f7fb]">
      <SEOHead title="ROCKCBT – Referral Wallet" description="Practise for exams and still earn with ROCKCBT referral rewards." path="/referrals" />
      <header className="sticky top-0 z-20 border-b border-[#e6eaf0] bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-[1080px] grid-cols-[44px_minmax(0,1fr)_44px] items-center px-4 py-3 sm:px-6">
          <Button variant="ghost" size="icon" aria-label="Go back" className="h-11 w-11 rounded-full" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-center text-lg font-bold text-[#171b2d]" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Refer & Earn</h1>
          <span aria-hidden="true" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1080px] px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-3">
        <div className="referral-layout">
          <section className="referral-hero relative overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/[0.14] via-card to-card p-5 sm:p-6">
            <div className="referral-hero-glow" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 max-w-2xl">
                <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-background/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                  <Gift className="h-3.5 w-3.5" /> Refer & Earn
                </div>
                <h1 className="text-2xl font-extrabold leading-[1.08] sm:text-3xl">Practise for exams.<br className="hidden sm:block" /> Earn by sharing ROCKCBT.</h1>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Invite people preparing for exams. Earn <span className="font-bold text-foreground">₦500</span> for every successful subscription.
                </p>
              </div>
              <div className="referral-steps shrink-0">
                <div><span>1</span><p>Share</p></div>
                <i />
                <div><span>2</span><p>Subscribe</p></div>
                <i />
                <div><span>3</span><p>Earn ₦500</p></div>
              </div>
            </div>
          </section>

          {loading ? (
            <div className="referral-wallet flex min-h-32 items-center justify-center rounded-2xl border bg-card text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading your referral wallet…
            </div>
          ) : loadError ? (
            <Card className="referral-wallet rounded-2xl">
              <CardContent className="space-y-3 p-5 text-center">
                <p className="font-semibold">Your referral wallet is not ready yet</p>
                <p className="text-sm text-muted-foreground">The referral database setup is still being prepared. Your account and practice progress are not affected.</p>
                <Button variant="outline" onClick={() => void loadReferralData()}>Try again</Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="referral-wallet referral-card overflow-hidden rounded-3xl border-primary/20 bg-gradient-to-br from-primary/[0.09] via-card to-card">
                <CardContent className="space-y-4 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Available to withdraw</p>
                      <p className="mt-1 text-3xl font-extrabold leading-tight sm:text-4xl">{money(wallet.available_balance)}</p>
                    </div>
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20"><Wallet className="h-6 w-6" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="referral-stat"><Coins className="h-4 w-4 text-amber-500" /><p>Pending</p><strong>{money(wallet.pending_balance)}</strong></div>
                    <div className="referral-stat"><TrendingUp className="h-4 w-4 text-emerald-500" /><p>Lifetime earned</p><strong>{money(wallet.lifetime_earned)}</strong></div>
                    <div className="referral-stat"><UserPlus className="h-4 w-4 text-primary" /><p>People referred</p><strong>{referralCount}</strong></div>
                    <div className="referral-stat"><Gift className="h-4 w-4 text-violet-500" /><p>Available rewards</p><strong>{rewards.filter((item) => item.status === "available").length}</strong></div>
                  </div>
                  <div>
                    <div className="mb-2 flex justify-between gap-2 text-[11px]">
                      <span className="text-muted-foreground">Progress to ₦1,000 minimum</span><span className="font-semibold">{Math.round(minimumProgress)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${minimumProgress}%` }} /></div>
                    <p className="mt-2 text-[11px] text-muted-foreground">{Number(wallet.available_balance) >= 1000 ? "You have reached the withdrawal minimum." : `${money(Math.max(0, 1000 - Number(wallet.available_balance)))} more to reach the withdrawal minimum.`}</p>
                  </div>
                </CardContent>
              </Card>

              <ReferralSharePanel referralCode={profile?.referral_code || ""} shareUrl={referralShareUrl} />

            <Dialog open={!!withdrawalConfirmation} onOpenChange={(open) => { if (!open) setWithdrawalConfirmation(null); }}>
              <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-3xl border-0 bg-transparent p-0 shadow-2xl [&>button]:right-4 [&>button]:top-4 [&>button]:z-20 [&>button]:rounded-full [&>button]:bg-white/10 [&>button]:p-2 [&>button]:text-white [&>button]:opacity-100 [&>button]:hover:bg-white/20 [&>button]:hover:text-white">
                {withdrawalConfirmation && (
                  <div className="overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
                    <div className={`relative overflow-hidden px-5 pb-7 pt-6 text-white sm:px-7 ${withdrawalConfirmation.status === "success" ? "bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-950" : withdrawalConfirmation.status === "failed" || withdrawalConfirmation.status === "reversed" ? "bg-gradient-to-br from-rose-950 to-slate-900" : "bg-gradient-to-br from-slate-950 via-slate-900 to-primary"}`}>
                      <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[28px] border-white/5" />
                      <div className="relative flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2"><img src={logoImg} alt="ROCKCBT" className="h-9 w-auto rounded-md bg-white p-1" /><span className="text-xs font-semibold tracking-[0.16em] text-white/75">ROCKCBT WALLET</span></div>
                        <Badge variant="secondary" className="border-white/15 bg-white/15 text-white">{withdrawalConfirmation.status === "success" ? "Successful" : withdrawalStatusLabel(withdrawalConfirmation.status)}</Badge>
                      </div>
                      <div className="relative pt-7 text-center">
                        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white">
                          {withdrawalConfirmation.status === "success" ? <CheckCircle2 className="h-8 w-8" /> : withdrawalConfirmation.status === "failed" || withdrawalConfirmation.status === "reversed" ? <span className="text-3xl font-bold">!</span> : <Loader2 className="h-7 w-7 animate-spin" />}
                        </div>
                        <h2 className="text-xl font-bold sm:text-2xl">{withdrawalConfirmation.status === "success" ? "Withdrawal successful!" : withdrawalConfirmation.status === "failed" ? "Withdrawal not completed" : withdrawalConfirmation.status === "reversed" ? "Transfer reversed" : "Withdrawal request received"}</h2>
                        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-white/70">{withdrawalConfirmation.status === "success" ? "Your referral earnings have reached your bank account. Congratulations, and thank you for growing with ROCKCBT." : withdrawalConfirmation.status === "failed" || withdrawalConfirmation.status === "reversed" ? "The transfer was not completed. Your available balance will be restored automatically." : "Your request has been received and is being processed securely. We'll update this status when the transfer is confirmed."}</p>
                        <p className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">{money(withdrawalConfirmation.amount)}</p>
                        <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.22em] text-white/60">Referral wallet payout</p>
                      </div>
                    </div>
                    <div className="space-y-4 p-5 sm:p-7">
                      <div className="grid gap-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                        <div className="min-w-0"><p className="text-xs font-medium text-slate-500">Account holder</p><p className="mt-1 break-words font-semibold text-slate-900">{withdrawalConfirmation.accountName}</p></div>
                        <div className="min-w-0"><p className="text-xs font-medium text-slate-500">Destination bank</p><p className="mt-1 break-words font-semibold text-slate-900">{withdrawalConfirmation.bankName}</p><p className="text-xs text-slate-500">{withdrawalConfirmation.accountNumberMasked}</p></div>
                        <div className="min-w-0"><p className="text-xs font-medium text-slate-500">Date & time</p><p className="mt-1 font-semibold text-slate-900">{new Date(withdrawalConfirmation.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p></div>
                        <div className="min-w-0"><p className="text-xs font-medium text-slate-500">Transaction reference</p><p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900">{withdrawalConfirmation.reference || "Referral withdrawal"}</p></div>
                      </div>
                      {withdrawalConfirmation.testMode && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">Paystack test mode: this is a simulated transfer. No real money was sent.</p>}
                      <Button className="h-11 w-full rounded-xl" onClick={() => void shareReceipt({ type: "Referral earnings withdrawal", amount: withdrawalConfirmation.amount, status: withdrawalConfirmation.status, date: withdrawalConfirmation.createdAt, reference: withdrawalConfirmation.reference, description: "ROCKCBT referral wallet payout" })}><Share2 className="mr-2 h-4 w-4" />Share transaction receipt</Button>
                      <p className="text-center text-xs text-slate-500">Your transaction details are available here whenever you view this receipt.</p>
                      <Button variant="ghost" className="h-10 w-full rounded-xl text-slate-500" onClick={() => setWithdrawalConfirmation(null)}>Back to referral wallet</Button>
                    </div>
                  </div>
                )}
                <DialogHeader className="sr-only"><DialogTitle>Referral withdrawal details</DialogTitle></DialogHeader>
              </DialogContent>
            </Dialog>
            {!withdrawalConfirmation && latestOpenWithdrawal && <Card className="referral-state rounded-2xl border-primary/20 bg-primary/[0.03]"><CardContent className="space-y-2 p-4"><div className="flex items-center gap-2">{latestOpenWithdrawal.status === "otp" ? <FileText className="h-5 w-5 text-primary" /> : <Loader2 className="h-5 w-5 animate-spin text-primary" />}<h2 className="font-bold">{latestOpenWithdrawal.status === "otp" ? "Withdrawal awaiting authorisation" : "Withdrawal processing"}</h2></div><p className="text-sm text-muted-foreground">Your request for <span className="font-semibold text-foreground">{money(latestOpenWithdrawal.amount)}</span> has been submitted.</p><p className="text-xs text-muted-foreground">{latestWithdrawalBank?.account_name || "Your saved account"} · {latestWithdrawalBank?.bank_name || "Bank transfer"} · {latestWithdrawalBank?.account_number_masked || ""}</p><p className="text-xs text-muted-foreground">{latestOpenWithdrawal.status === "otp" ? "Your request is awaiting secure platform authorisation. You do not need to enter the Paystack code. Once approved, Paystack will process the transfer." : "Your payout is being processed. The money will be delivered to the bank account above after Paystack confirms the transfer."}</p></CardContent></Card>}
            <Card className="referral-bank rounded-2xl shadow-sm">
              <CardContent className="space-y-3 p-3 sm:p-4">
                <div className="flex items-center gap-2"><Landmark className="h-5 w-5 text-primary" /><div><h2 className="font-bold">Bank account</h2><p className="text-xs text-muted-foreground">Verify the account name before saving your payout account.</p></div></div>
                {bankAccounts.map((account) => (
                  <div key={account.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{account.account_name}</p><p className="text-xs text-muted-foreground">{account.bank_name} · {account.account_number_masked}</p></div>
                    <Badge variant="secondary">{account.paystack_recipient_code.startsWith("TEST:") ? "Test only" : "Verified"}</Badge>
                  </div>
                ))}
                {showBankSetup && <>
                <p className="text-xs text-muted-foreground">The verified bank account holder name must match your ROCKCBT signup name: <span className="font-semibold text-foreground">{user?.user_metadata?.full_name || "your registered full name"}</span>.</p>
                {testModeEnabled && <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
                  <p className="text-sm font-semibold">Paystack test mode</p>
                  <p className="text-xs text-muted-foreground">Add a clearly marked test recipient to check the bank-setup screen without using your real account. No payout can be made to this test recipient.</p>
                  <Button type="button" variant="outline" className="w-full" disabled={bankBusy} onClick={() => void saveTestBank()}>
                    {bankBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Add Paystack test bank account
                  </Button>
                </div>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><Label htmlFor="referral-bank">Bank</Label>
                    <select id="referral-bank" value={bankCode} onChange={(event) => { const selected = banks.find((item) => item.code === event.target.value); setBankCode(event.target.value); setBankName(selected?.name || ""); setVerifiedAccountName(""); }} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                      <option value="">Select your bank</option>{banks.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="referral-account-number">10-digit account number</Label><Input id="referral-account-number" inputMode="numeric" maxLength={10} value={accountNumber} onChange={(event) => { setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 10)); setVerifiedAccountName(""); }} placeholder="Enter account number" /></div>
                </div>
                <p className="text-xs text-muted-foreground">Choose a bank from the list. Paystack must verify the account before it can be saved; test-mode verification limits cannot be bypassed by entering a bank code manually.</p>
                {verifiedAccountName && <div className="rounded-xl border border-primary/30 bg-primary/5 p-3"><p className="text-xs text-muted-foreground">Paystack verified account name</p><p className="font-semibold">{verifiedAccountName}</p></div>}
                {!verifiedAccountName ? <Button variant="outline" className="w-full" disabled={bankBusy || !banks.length} onClick={() => void verifyBank()}>{bankBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Verify account</Button> :
                  <Button className="w-full" disabled={bankBusy} onClick={() => void saveBank()}>{bankBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Confirm and save bank account</Button>}
                </>}
                {!showBankSetup && <Button variant="outline" className="w-full" onClick={() => setShowBankSetup(true)}>{bankAccounts.length ? "Add another bank account" : "Add bank account"}</Button>}
              </CardContent>
            </Card>

            <Card className="referral-withdraw rounded-2xl shadow-sm">
              <CardContent className="space-y-2.5 p-3 sm:p-4">
                <div className="flex items-center gap-2"><ArrowDownToLine className="h-5 w-5 text-primary" /><div><h2 className="font-bold">Withdraw referral earnings</h2><p className="text-xs text-muted-foreground">Minimum withdrawal is ₦1,000.</p></div></div>
                {recoveryBalance > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
                    <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                      Referral balance recovery
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {money(recoveryBalance)} is currently being recovered from future referral
                      rewards following a previous subscription refund. New rewards may be
                      applied toward this balance before becoming withdrawable.
                    </p>
                  </div>
                )}

                {withdrawalsBlocked && (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-3">
                    <p className="text-sm font-semibold text-destructive">
                      Withdrawals temporarily restricted
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Your referral withdrawals are temporarily on hold. Please contact ROCKCBT support so we can help you.
                    </p>
                  </div>
                )}
                {bankAccounts.length > 0 ? <>
                  <div className="mb-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">Withdrawal destination: <span className="font-semibold text-foreground">{bankAccounts.find((account) => account.id === withdrawBankId)?.account_name || "Select a verified bank account"}</span></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="withdraw-amount">Amount (₦)</Label><Input id="withdraw-amount" type="number" min="1000" step="1" value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} aria-invalid={Boolean(withdrawalAmountError)} />
                      {withdrawAmount.trim() !== "" && withdrawalAmountError && <p className="text-xs text-destructive">{withdrawalAmountError}</p>}</div>
                    <div className="space-y-1.5"><Label htmlFor="withdraw-bank">Send to</Label>
                      <select id="withdraw-bank" value={withdrawBankId} onChange={(event) => setWithdrawBankId(event.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                        <option value="">Select saved account</option>{bankAccounts.map((account) => <option key={account.id} value={account.id}>{account.bank_name} · {account.account_number_masked}</option>)}
                      </select>
                    </div>
                  </div>
                </> : <p className="text-sm text-muted-foreground">Add a bank account in your name to continue. We will verify it before any withdrawal.</p>}
                {bankAccounts.find((account) => account.id === withdrawBankId)?.paystack_recipient_code.startsWith("TEST:") && <p className="text-xs text-amber-700 dark:text-amber-400">This is a test recipient. Test-mode withdrawals can be simulated; no real money will be sent.</p>}
                <Button
                  className="w-full"
                  disabled={
                    withdrawalsBlocked ||
                    withdrawBusy ||
                    Boolean(withdrawalAmountError) ||
                    (bankAccounts.length > 0 && !withdrawBankId)
                  }
                  onClick={() => {
                    if (withdrawalsBlocked) return;
                    if (!bankAccounts.length) {
                      setShowBankSetup(true);
                      return;
                    }
                    void requestWithdrawal();
                  }}
                >
                  {withdrawBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{bankAccounts.find((account) => account.id === withdrawBankId)?.paystack_recipient_code.startsWith("TEST:") ? "Request test withdrawal" : bankAccounts.length ? "Request withdrawal" : "Add bank account to withdraw"}
                </Button>
                <p className="text-[11px] text-muted-foreground">Your available balance is reserved when you submit. It is restored automatically if Paystack reports a failed transfer.</p>
              </CardContent>
            </Card>

            <Card id="rewards-history" className="referral-rewards rounded-2xl shadow-sm">
              <CardContent className="space-y-2 p-3 sm:p-4">
                <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Referral earnings history</h2><Badge variant="secondary">₦500 each</Badge></div>
                <div className="referral-history-list space-y-2 pr-1">
                  {rewards.length === 0 ? <p className="py-3 text-center text-sm text-muted-foreground">Your successful referrals and rewards will appear here.</p> : rewards.map((reward) => (
                    <div key={reward.id} className="flex flex-col gap-2 border-b pb-2 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0"><p className="text-sm font-semibold">Referral reward</p><p className="text-xs text-muted-foreground">{new Date(reward.reversed_at || reward.available_at || reward.created_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p><Badge className="mt-1" variant={reward.status === "available" ? "default" : reward.status === "reversed" ? "destructive" : "secondary"}>{reward.status}</Badge></div>
                      <div className="flex items-center justify-between gap-2 sm:justify-end"><p className="text-sm font-bold">+{money(reward.amount)}</p><Button size="sm" variant="outline" className="h-11 rounded-xl text-xs" onClick={() => void shareReceipt({ type: "Referral earnings", amount: reward.amount, status: reward.status, date: reward.reversed_at || reward.available_at || reward.created_at, reference: reward.id, description: "ROCKCBT referral reward" })}><Share2 className="mr-1 h-3 w-3" />Share receipt</Button></div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card id="withdrawal-history" className="referral-withdrawals rounded-2xl shadow-sm">
              <CardContent className="space-y-2 p-3 sm:p-4">
                <div><h2 className="font-bold">Withdrawal history</h2><p className="text-xs text-muted-foreground">Every withdrawal request and its latest status.</p></div>
                <div className="referral-withdrawal-history-list space-y-3 pr-1">
                  {withdrawals.length === 0 ? <p className="py-3 text-center text-sm text-muted-foreground">You have not made a withdrawal yet.</p> : withdrawals.map((item) => (
                  <div key={item.id} className="flex flex-col gap-3 border-b pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0"><p className="text-sm font-semibold">{money(item.amount)}</p><p className="text-xs text-muted-foreground">{new Date(item.completed_at || item.requested_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p><Badge className="mt-1" variant={item.status === "success" ? "default" : item.status === "failed" || item.status === "reversed" ? "destructive" : "secondary"}>{withdrawalStatusLabel(item.status)}</Badge></div>
                    <div className="flex w-full gap-2 self-stretch sm:w-auto sm:self-auto">
                      <Button size="sm" variant="outline" className="h-11 flex-1 whitespace-nowrap rounded-xl sm:flex-none" onClick={() => {
                        const account = bankAccounts.find((entry) => entry.id === item.bank_account_id);
                        setWithdrawalConfirmation({
                          amount: item.amount,
                          bankName: account?.bank_name || "Bank transfer",
                          accountName: account?.account_name || "Account holder",
                          accountNumberMasked: account?.account_number_masked || "",
                          reference: item.reference || item.id,
                          status: item.status,
                          testMode: Boolean(account?.paystack_recipient_code?.startsWith("TEST:")),
                          createdAt: item.completed_at || item.requested_at,
                        });
                      }}><FileText className="mr-1.5 h-3.5 w-3.5" />View receipt</Button>
                      <Button size="sm" variant="outline" className="h-11 flex-1 whitespace-nowrap rounded-xl sm:flex-none" onClick={() => void shareReceipt({ type: "Referral withdrawal", amount: item.amount, status: item.status, date: item.completed_at || item.requested_at, reference: item.reference || item.id, description: "ROCKCBT referral wallet payout" })}><Share2 className="mr-1.5 h-3.5 w-3.5" />Share receipt</Button>
                    </div>
                  </div>
                ))}
                </div>
              </CardContent>
            </Card>
          </>
        )}
          <div className="referral-footer flex flex-wrap items-center justify-center gap-3 pb-2 text-center text-xs leading-relaxed">
            <Link to="/notifications" className="font-semibold text-primary hover:underline">View complete account history</Link>
            <span className="text-muted-foreground">Rewards are credited after a successful subscription · Minimum withdrawal: ₦1,000</span>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Referral;
