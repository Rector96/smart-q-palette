import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Users, CreditCard, BookOpen, BarChart3, Settings, LogOut, Shield, Library, Mail, ArrowUpRight, Headset, Search, Sparkles, Banknote, ClipboardList } from "lucide-react";
import Logo from "@/components/Logo";
import { useAdmin } from "@/hooks/useAdmin";

const AdminDashboard = () => {
  const { signOut } = useAuth();
  const { isAdmin, isSupportAgent } = useAdmin();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ totalUsers: 0, paidUsers: 0, revenue: 0, refunds: 0, totalSessions: 0, completedSessions: 0, todaySignups: 0, todaySessions: 0, totalQuestions: 0 });
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
      setLoading(true);
      setStatsError(null);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayIso = today.toISOString();
      const results = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }).is("anonymized_at", null),
        supabase.from("profiles").select("*", { count: "exact", head: true }).is("anonymized_at", null).eq("is_subscribed", true),
        supabase.from("payments").select("amount, refunded_amount_kobo").in("status", ["success", "refunded"]),
        supabase.from("exam_sessions").select("*", { count: "exact", head: true }),
        supabase.from("exam_sessions").select("*", { count: "exact", head: true }).eq("completed", true),
        supabase.from("profiles").select("*", { count: "exact", head: true }).is("anonymized_at", null).gte("created_at", todayIso),
        supabase.from("exam_sessions").select("*", { count: "exact", head: true }).gte("started_at", todayIso),
        supabase.from("questions").select("*", { count: "exact", head: true }).eq("is_published", true),
      ]);
      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;
      const [
        { count: totalUsers },
        { count: paidUsers },
        { data: payments },
        { count: totalSessions },
        { count: completedSessions },
        { count: todaySignups },
        { count: todaySessions },
        { count: totalQuestions },
      ] = results;
      const refunds = payments?.reduce((sum, payment) => sum + Number(payment.refunded_amount_kobo || 0) / 100, 0) || 0;
      const revenue = payments?.reduce((sum, payment) => sum + Number(payment.amount || 0) - Number(payment.refunded_amount_kobo || 0) / 100, 0) || 0;
      if (active) {
        setStats({
          totalUsers: totalUsers || 0,
          paidUsers: paidUsers || 0,
          revenue,
          refunds,
          totalSessions: totalSessions || 0,
          completedSessions: completedSessions || 0,
          todaySignups: todaySignups || 0,
          todaySessions: todaySessions || 0,
          totalQuestions: totalQuestions || 0,
        });
        setLoading(false);
      }
    };
    void fetchStats().catch((error) => {
      console.error("Admin dashboard metrics failed to load:", error);
      if (active) {
        setStatsError("Some monitoring data could not be loaded. Figures are hidden to avoid showing incorrect totals.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [refreshKey]);


  const metrics = [
    { icon: Users, label: "Total customers", value: stats.totalUsers.toLocaleString(), hint: "Registered accounts", to: "/admin/users", tone: "text-primary bg-primary/10" },
    { icon: CreditCard, label: "Paid customers", value: stats.paidUsers.toLocaleString(), hint: "Active access", to: "/admin/users", tone: "text-emerald-600 bg-emerald-500/10" },
    { icon: BarChart3, label: "Net payments", value: "₦" + stats.revenue.toLocaleString(), hint: "Successful payments after refunds", to: "/admin/payments", tone: "text-amber-600 bg-amber-500/10" },
    { icon: Banknote, label: "Refunds issued", value: "₦" + stats.refunds.toLocaleString(), hint: "Recorded Paystack refunds", to: "/admin/payments", tone: "text-orange-600 bg-orange-500/10" },
    { icon: BookOpen, label: "Available questions", value: stats.totalQuestions.toLocaleString(), hint: "Published questions", to: "/admin/content", tone: "text-violet-600 bg-violet-500/10" },
    { icon: Users, label: "New today", value: stats.todaySignups.toLocaleString(), hint: "Student registrations today", to: "/admin/users", tone: "text-sky-600 bg-sky-500/10" },
    { icon: BarChart3, label: "Exams today", value: stats.todaySessions.toLocaleString(), hint: "Exam sessions started today", to: "/admin/users", tone: "text-indigo-600 bg-indigo-500/10" },
    { icon: BookOpen, label: "Completed exams", value: stats.completedSessions.toLocaleString(), hint: "Successfully completed sessions", to: "/admin/users", tone: "text-teal-600 bg-teal-500/10" },
  ];
  const sections = [
    { icon: Users, title: "Customers", description: "Find accounts, check access and help students.", to: "/admin/users", action: "Manage customers" },
    { icon: CreditCard, title: "Payments & access", description: "Review payments and activate verified transfers.", to: "/admin/payments", action: "Open payments" },
    { icon: Banknote, title: "Referral payouts", description: "Approve Paystack transfer codes and track referral withdrawals.", to: "/admin/referrals", action: "Manage referral payouts" },
    { icon: ClipboardList, title: "Admin audit history", description: "Review account, access and payment actions performed by administrators.", to: "/admin/audit", action: "Review audit history" },
    { icon: BookOpen, title: "Question bank", description: "Manage subjects, questions and learning content.", to: "/admin/content", action: "Manage content" },
    { icon: Library, title: "Digital library", description: "Manage books and learning resources.", to: "/admin/library", action: "Open library" },
    { icon: Mail, title: "Communication", description: "Send important updates to your users.", to: "/admin/email", action: "Send message" },
    { icon: Settings, title: "Platform settings", description: "Review administrator and platform settings.", to: "/admin/settings", action: "Open settings" },
  ];
  const visibleSections = isAdmin ? sections : sections.filter((item) => ["/admin/users", "/admin/payments"].includes(item.to));
  const visibleMetrics = isAdmin ? metrics : metrics.filter((item) => ["/admin/users", "/admin/payments"].includes(item.to));

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Logo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex items-center gap-2"><Shield className="h-4 w-4 text-primary" /><span className="truncate text-sm font-bold">ROCKCBT</span><Badge variant="secondary" className="hidden sm:inline-flex text-[10px]">{isSupportAgent && !isAdmin ? "Customer care" : "Admin centre"}</Badge></div>
              <p className="text-[11px] text-muted-foreground">{isSupportAgent && !isAdmin ? "Customer support workspace" : "Platform control centre"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={() => navigate("/dashboard")}>Student view</Button>}
            <Button variant="ghost" size="icon" aria-label="Sign out" onClick={signOut}><LogOut className="h-4 w-4" /></Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-sm sm:p-7">
          <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[32px] border-white/5" />
          <div className="relative z-10 flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs text-blue-100"><Sparkles className="h-3.5 w-3.5" /> Admin workspace</div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{isSupportAgent && !isAdmin ? "Welcome to customer care." : "Good to see you."}</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/85">{isSupportAgent && !isAdmin ? "Find customers, confirm offline payments and resolve account access issues." : "Manage customers, resolve payment issues and keep the learning platform running smoothly from one place."}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild className="bg-white text-slate-950 hover:bg-blue-50"><Link to="/admin/users"><Search className="mr-2 h-4 w-4" /> Find a customer</Link></Button>
              <Button asChild variant="outline" className="border-white/25 bg-white/10 text-white hover:bg-white/15 hover:text-white"><Link to="/admin/payments"><CreditCard className="mr-2 h-4 w-4" /> Record payment</Link></Button>
            </div>
          </div>
        </section>

        {statsError && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-sm font-semibold text-destructive">Monitoring data unavailable</p><p className="mt-1 text-xs text-muted-foreground">{statsError}</p></div>
            <Button variant="outline" size="sm" onClick={() => { setLoading(true); setRefreshKey((value) => value + 1); }}>Retry</Button>
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {metrics.map((item) => (
            <Link key={item.label} to={item.to} className="group min-w-0">
              <Card className="h-full border-border/70 transition-all group-hover:-translate-y-0.5 group-hover:border-primary/30 group-hover:shadow-sm">
                <CardContent className="flex items-start gap-3 p-4 sm:p-5">
                  <div className={"rounded-xl p-2.5 " + item.tone}><item.icon className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-muted-foreground">{item.label}</p><p className="mt-1 truncate text-xl font-bold tracking-tight sm:text-2xl">{loading || statsError ? "—" : item.value}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{item.hint}</p></div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </CardContent>
              </Card>
            </Link>
          ))}
        </section>

        <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-3">
            <div className="flex items-end justify-between gap-3"><div><h2 className="text-base font-bold">Workspace</h2><p className="text-xs text-muted-foreground">Choose what you need to manage.</p></div><Badge variant="outline" className="hidden sm:inline-flex">{visibleSections.length} work areas</Badge></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {visibleSections.map((item) => (
                <Link key={item.to} to={item.to} className="group">
                  <Card className="h-full border-border/70 transition-all group-hover:border-primary/30 group-hover:shadow-sm">
                    <CardContent className="flex h-full items-start gap-3 p-4 sm:p-5">
                      <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><item.icon className="h-5 w-5" /></div>
                      <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</p><p className="mt-3 inline-flex items-center text-xs font-semibold text-primary">{item.action}<ArrowUpRight className="ml-1 h-3.5 w-3.5" /></p></div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
          <aside className="space-y-3">
            {isAdmin && <Card className="border-primary/15 bg-primary/[0.03]"><CardContent className="flex items-start gap-3 p-4"><div className="rounded-lg bg-primary/10 p-2 text-primary"><Headset className="h-4 w-4" /></div><div className="min-w-0"><h3 className="text-sm font-semibold">Customer care shortcut</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">Search a customer, check their access and resolve a payment issue.</p><Link to="/admin/users" className="mt-3 inline-flex items-center text-xs font-semibold text-primary">Open customer list <ArrowUpRight className="ml-1 h-3.5 w-3.5" /></Link></div></CardContent></Card>}
          </aside>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[11px] text-muted-foreground"><span>ROCKCBT · Admin workspace</span><span>Administrative actions are logged</span></div>
      </main>
    </div>
  );
};

export default AdminDashboard;
