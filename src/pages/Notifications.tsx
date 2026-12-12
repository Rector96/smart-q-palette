import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Activity as ActivityIcon, ArrowLeft, Bell, CheckCheck, CheckCircle2, ChevronDown, CircleAlert, CreditCard, ExternalLink, Gift, RefreshCw, Share2, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import DesktopHeader from "@/components/DesktopHeader";
import logoImg from "@/assets/logo.webp";
import { shareTransactionReceipt } from "@/lib/transactionReceipt";
import { useToast } from "@/hooks/use-toast";

type Activity = {
  id: string; title: string; description: string; amount: number; status: string;
  date: string; reference: string; kind: "payment" | "reward" | "withdrawal";
  detail: string; href: string;
};
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(amount) || 0);
const readKey = (id: string) => `sqp-notifications-read-${id}`;
const formatDate = (date: string) => new Date(date).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const storedReadIds = (key: string): string[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(stored) && stored.every((id): id is string => typeof id === "string") ? stored : [];
  } catch {
    return [];
  }
};

const Notifications = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const initialReadMarked = useRef(false);
  const storageKey = user ? readKey(user.id) : "";
  const shareReceipt = async (item: Activity) => {
    try {
      const result = await shareTransactionReceipt({
        brand: "ROCKCBT",
        type: item.kind === "payment" ? "Subscription payment" : item.kind === "reward" ? "Referral earnings" : "Referral withdrawal",
        amount: item.amount,
        status: item.status,
        date: item.date,
        reference: item.reference,
        description: item.description + " · " + item.detail,
        logoSrc: logoImg,
      });
      if (result === "downloaded") toast({ title: "Receipt image ready", description: "Your ROCKCBT receipt has been downloaded and is ready to share." });
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast({ title: "Could not share receipt", description: (error as Error).message || "Please try again.", variant: "destructive" });
    }
  };

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError("");
    const [payments, rewards, withdrawals] = await Promise.all([
      supabase.from("payments").select("id,amount,refunded_amount_kobo,status,reference,payment_method,created_at,updated_at,verified_at,plan_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("referral_rewards").select("id,amount,status,payment_id,created_at,available_at,reversed_at").eq("referrer_user_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.from("referral_withdrawals").select("id,amount,status,reference,requested_at,completed_at,failure_reason,bank_account_id").eq("user_id", user.id).order("requested_at", { ascending: false }).limit(100),
    ]);
    const failed = [payments, rewards, withdrawals].find((x) => x.error);
    if (failed) { setError(failed.error.message || "We could not load your account history."); setActivities([]); setLoading(false); return; }
    const rows: Activity[] = [];
    (payments.data || []).forEach((r) => {
      const grossAmount = Number(r.amount);
      const refundAmount = Number(r.refunded_amount_kobo || 0) / 100;
      const netAmount = grossAmount - refundAmount;
      const fullyRefunded = r.status === "refunded";
      const partiallyRefunded = r.status === "success" && refundAmount > 0;
      rows.push({
        id: `payment-${r.id}`,
        title: fullyRefunded
          ? "Subscription payment refunded"
          : partiallyRefunded
          ? "Subscription payment partially refunded"
          : r.status === "success"
          ? "Subscription payment successful"
          : r.status === "failed"
          ? "Subscription payment failed"
          : "Subscription payment pending",
        description: `${money(grossAmount)} gross · ${money(refundAmount)} refunded · ${money(netAmount)} net · ${r.payment_method || "Payment"} · ${r.plan_id || "Subscription"}`,
        amount: grossAmount, status: partiallyRefunded ? "partial_refund" : String(r.status),
        date: r.verified_at || r.updated_at || r.created_at,
        reference: r.reference || r.id, kind: "payment",
        detail: fullyRefunded
          ? "The full payment was refunded. Access remains active only if another valid payment or administrator entitlement applies."
          : partiallyRefunded
          ? "A partial refund was recorded. The displayed net amount is the original payment less recorded refunds."
          : r.status === "success"
          ? "Your subscription payment has been confirmed and recorded on your account."
          : r.status === "failed"
          ? "This payment was not completed. If money was deducted, contact support with the reference below."
          : "This payment is awaiting confirmation.",
        href: `/notifications#payment-${r.id}`,
      });
    });
    (rewards.data || []).forEach((r) => rows.push({
      id: `reward-${r.id}`, title: r.status === "reversed" ? "Referral reward reversed" : "Referral reward earned",
      description: `Referral commission · ${money(Number(r.amount))}`,
      amount: Number(r.amount), status: String(r.status), date: r.reversed_at || r.available_at || r.created_at,
      reference: r.payment_id || r.id, kind: "reward",
      detail: r.status === "reversed" ? "This reward was reversed following a payment reversal or refund." : "This reward is linked to a successful subscription made through your referral link.",
      href: "/referrals#rewards-history",
    }));
    (withdrawals.data || []).forEach((r) => rows.push({
      id: `withdrawal-${r.id}`, title: r.status === "success" ? "Withdrawal paid" : ["failed", "reversed"].includes(r.status) ? "Withdrawal not completed" : "Withdrawal request update",
      description: `Bank payout · ${money(Number(r.amount))}`,
      amount: Number(r.amount), status: String(r.status), date: r.completed_at || r.requested_at,
      reference: r.reference || r.id, kind: "withdrawal",
      detail: r.status === "success" ? "The payout was marked successful by the payment provider." : r.status === "failed" || r.status === "reversed" ? `The payout did not complete. ${r.failure_reason || "The available balance is restored according to the withdrawal process."}` : "Your withdrawal request has been received and is being processed.",
      href: "/referrals#withdrawal-history",
    }));
    rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    // Opening the activity page marks everything already present as read.
    // Future realtime arrivals remain unread and can show the badge again.
    if (!initialReadMarked.current) {
      const existingReadIds = (() => {
        try { return storedReadIds(storageKey); }
        catch { return []; }
      })();
      const nextReadIds = Array.from(new Set([...existingReadIds, ...rows.map((row) => row.id)])).slice(-300);
      setReadIds(nextReadIds);
      try { localStorage.setItem(storageKey, JSON.stringify(nextReadIds)); } catch {
        // The current page still tracks read state in memory when storage is unavailable.
      }
      initialReadMarked.current = true;
    }
    setActivities(rows); setLoading(false);
  }, [user, storageKey]);

  useEffect(() => {
    if (!user) return;
    setReadIds(storedReadIds(storageKey));
    void load();
    const channel = supabase.channel(`notification-history-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "payments", filter: `user_id=eq.${user.id}` }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "referral_rewards", filter: `referrer_user_id=eq.${user.id}` }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "referral_withdrawals", filter: `user_id=eq.${user.id}` }, () => { void load(); })
      .subscribe((status) => { setRealtimeConnected(status === "SUBSCRIBED"); });
    return () => { void supabase.removeChannel(channel); };
  }, [user, storageKey, load]);

  const unread = useMemo(() => activities.filter((a) => !readIds.includes(a.id)).length, [activities, readIds]);
  const activityCounts = useMemo(() => activities.reduce((counts, activity) => {
    counts[activity.kind] += 1;
    return counts;
  }, { payment: 0, reward: 0, withdrawal: 0 }), [activities]);
  const markRead = (id: string) => {
    const next = Array.from(new Set([...readIds, id]));
    setReadIds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next.slice(-300))); } catch {
      // The current page still tracks read state in memory when storage is unavailable.
    }
  };
  const markAllRead = () => {
    const next = Array.from(new Set([...readIds, ...activities.map((a) => a.id)]));
    setReadIds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next.slice(-300))); } catch {
      // The current page still tracks read state in memory when storage is unavailable.
    }
  };
  const statusClass = (status: string) => {
    if (status === "success" || status === "available") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    if (status === "failed" || status === "reversed") return "border-destructive/20 bg-destructive/10 text-destructive";
    if (status === "pending" || status === "partial_refund") return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    return "border-border bg-muted text-muted-foreground";
  };
  const kindLabel: Record<Activity["kind"], string> = {
    payment: "Subscription payment",
    reward: "Referral reward",
    withdrawal: "Withdrawal",
  };
  const kindAccent: Record<Activity["kind"], string> = {
    payment: "bg-sky-500",
    reward: "bg-emerald-500",
    withdrawal: "bg-violet-500",
  };
  const kindIconClass: Record<Activity["kind"], string> = {
    payment: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    reward: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    withdrawal: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  };
  const icon = (kind: Activity["kind"]) => kind === "payment" ? <CreditCard className="h-5 w-5" /> : kind === "reward" ? <Gift className="h-5 w-5" /> : <Wallet className="h-5 w-5" />;

  return (
    <div className="min-h-[100dvh] bg-background">
      <DesktopHeader profileName={user?.user_metadata?.full_name || null} isPro={false} />
      <main className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:py-8">
        <header className="flex items-start gap-3 sm:items-center">
          <Button variant="outline" size="icon" className="mt-1 h-10 w-10 shrink-0 rounded-xl sm:mt-0" onClick={() => window.history.back()} aria-label="Go back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Account center</p>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Activity</h1>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">Payments, referral rewards and withdrawals, all in one place.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto h-10 w-10 shrink-0 rounded-xl px-0 sm:w-auto sm:gap-2 sm:px-3"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh activity"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </header>

        <section className="relative overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/[0.08] via-card to-card shadow-sm">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Your account overview</p>
                <p className="mt-0.5 text-sm font-semibold sm:text-base">Every transaction, clearly tracked</p>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold sm:text-xs ${realtimeConnected ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-border bg-background/70 text-muted-foreground"}`}
                aria-live="polite"
                aria-label={realtimeConnected ? "Live updates connected" : "Connecting to live updates"}
                title={realtimeConnected ? "Live updates connected" : "Connecting to live updates"}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${realtimeConnected ? "animate-pulse bg-emerald-500" : "bg-muted-foreground/60"}`} />
                {realtimeConnected ? "Live" : "Connecting"}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-5 sm:gap-3">
              {[
                { label: "Payments", count: activityCounts.payment, color: "text-sky-600 dark:text-sky-400" },
                { label: "Rewards", count: activityCounts.reward, color: "text-emerald-600 dark:text-emerald-400" },
                { label: "Withdrawals", count: activityCounts.withdrawal, color: "text-violet-600 dark:text-violet-400" },
              ].map(({ label, count, color }) => (
                <div key={label} className="min-w-0 rounded-2xl border border-border/50 bg-background/70 p-3 sm:p-4">
                  <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">{label}</p>
                  <p className={`mt-1 text-lg font-bold tabular-nums sm:text-2xl ${color}`}>{loading ? "—" : count}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <Card className="rounded-2xl border-border/60 shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ActivityIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold">Recent activity</h2>
                <p className="text-xs text-muted-foreground">{activities.length} records · {unread} unread on this device</p>
              </div>
            </div>
            {unread ? (
              <Button variant="outline" size="sm" className="min-h-10 w-full rounded-xl sm:w-auto" onClick={markAllRead}>
                <CheckCheck className="mr-1.5 h-4 w-4" />Mark all read
              </Button>
            ) : (
              <span className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />All caught up
              </span>
            )}
          </CardContent>
        </Card>

        {error && (
          <Card className="rounded-2xl border-destructive/20 bg-destructive/[0.03]">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                  <CircleAlert className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Could not load activity</p>
                  <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                </div>
              </div>
              <Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => void load()}>Try again</Button>
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="space-y-3" aria-label="Loading account activity" aria-busy="true">
            {[0, 1, 2].map((item) => (
              <div key={item} className="animate-pulse rounded-3xl border border-border/60 bg-card p-4 sm:p-5">
                <div className="flex gap-3">
                  <div className="h-11 w-11 rounded-2xl bg-muted" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-4 w-2/5 rounded bg-muted" />
                    <div className="h-3 w-1/4 rounded bg-muted" />
                    <div className="mt-4 h-3 w-full rounded bg-muted" />
                    <div className="h-3 w-3/5 rounded bg-muted" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : !error && activities.length === 0 ? (
          <Card className="rounded-3xl border-dashed border-border/70">
            <CardContent className="px-6 py-12 text-center sm:py-16">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Bell className="h-6 w-6" />
              </div>
              <p className="mt-4 font-semibold">No activity yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Payments, referral rewards and withdrawal updates will appear here when they happen.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {activities.map((item) => {
              const isUnread = !readIds.includes(item.id);
              return (
                <Card
                  id={item.id}
                  key={item.id}
                  className={`group overflow-hidden rounded-3xl border-border/60 bg-card shadow-sm transition-all hover:border-border hover:shadow-md ${isUnread ? "border-primary/30 bg-primary/[0.025] shadow-primary/5" : ""}`}
                >
                  <CardContent className="flex p-0">
                    <div className={`w-1 shrink-0 ${kindAccent[item.kind]}`} />
                    <div className="min-w-0 flex-1 p-4 sm:p-5">
                      <div className="flex items-start gap-3">
                        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${kindIconClass[item.kind]}`}>
                          {icon(item.kind)}
                        </div>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold leading-snug sm:text-base">{item.title}</h3>
                            {isUnread && <Badge className="h-5 bg-primary/10 px-2 text-[10px] text-primary hover:bg-primary/10">New</Badge>}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{kindLabel[item.kind]} · {formatDate(item.date)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold tabular-nums sm:text-lg">{money(item.amount)}</p>
                          <Badge variant="outline" className={`mt-1 max-w-28 truncate capitalize ${statusClass(item.status)}`}>{item.status.replace(/_/g, " ")}</Badge>
                        </div>
                      </div>

                      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>

                      <details className="group/details mt-3">
                        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-xl border border-border/50 bg-muted/25 px-3 py-2 text-xs font-medium marker:hidden hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="inline-flex items-center gap-2">
                            <ActivityIcon className="h-3.5 w-3.5 text-muted-foreground" />
                            Transaction details
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-primary">
                            View details <ChevronDown className="h-3.5 w-3.5 transition-transform group-open/details:rotate-180" />
                          </span>
                        </summary>
                        <div className="mt-2 grid gap-2 rounded-2xl border border-border/50 bg-muted/30 p-3 text-xs sm:grid-cols-2">
                          <div>
                            <p className="text-muted-foreground">Activity type</p>
                            <p className="mt-0.5 font-medium capitalize">{item.kind}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Date & time</p>
                            <p className="mt-0.5 font-medium">{formatDate(item.date)}</p>
                          </div>
                          <div className="min-w-0 sm:col-span-2">
                            <p className="text-muted-foreground">Reference</p>
                            <p className="mt-0.5 break-all font-mono font-medium">{item.reference}</p>
                          </div>
                          <div className="sm:col-span-2">
                            <p className="text-muted-foreground">Transaction summary</p>
                            <p className="mt-0.5 leading-relaxed font-medium">{item.description}</p>
                          </div>
                        </div>
                      </details>

                      <div className="mt-3 flex flex-col gap-2 border-t border-border/50 pt-3 sm:flex-row sm:items-center sm:justify-between">
                        <Link
                          to={item.href}
                          onClick={() => markRead(item.id)}
                          className="inline-flex min-h-9 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                        >
                          Open {item.kind === "payment" ? "account" : "referral"} page <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button variant="outline" size="sm" className="h-9 rounded-xl px-3" onClick={() => void shareReceipt(item)}>
                            <Share2 className="mr-1.5 h-3.5 w-3.5" />Share receipt
                          </Button>
                          {isUnread ? (
                            <Button variant="ghost" size="sm" className="h-9 rounded-xl px-3" onClick={() => markRead(item.id)}>
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />Mark as read
                            </Button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />Read
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-2 pt-1 text-xs">
          <Link to="/referrals" className="rounded-full border border-border/60 bg-card px-3 py-2 font-medium text-muted-foreground transition-colors hover:border-primary/30 hover:text-primary">Open referral wallet</Link>
          <Link to="/profile" className="rounded-full border border-border/60 bg-card px-3 py-2 font-medium text-muted-foreground transition-colors hover:border-primary/30 hover:text-primary">Open profile</Link>
        </div>
      </main>
    </div>
  );
};
export default Notifications;
