import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  BookOpen,
  ClipboardList,
  CreditCard,
  Headset,
  LayoutDashboard,
  Library,
  LogOut,
  Mail,
  Menu,
  Settings,
  Shield,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import Logo from "@/components/Logo";

const navigation = [
  {
    label: "Workspace",
    items: [{ label: "Dashboard", to: "/admin", icon: LayoutDashboard }],
  },
  {
    label: "Manage",
    items: [
      { label: "Customers", to: "/admin/users", icon: Users },
      { label: "Payments & access", to: "/admin/payments", icon: CreditCard },
      { label: "Referral payouts", to: "/admin/referrals", icon: Headset, adminOnly: true },
      { label: "Audit history", to: "/admin/audit", icon: ClipboardList, adminOnly: true },
    ],
  },
  {
    label: "Content",
    items: [
      { label: "Question bank", to: "/admin/content", icon: BookOpen, adminOnly: true },
      { label: "Learning Hub", to: "/admin/blog", icon: BookOpen, adminOnly: true },
      { label: "Digital library", to: "/admin/library", icon: Library, adminOnly: true },
    ],
  },
  {
    label: "Platform",
    items: [
      { label: "Email", to: "/admin/email", icon: Mail, adminOnly: true },
      { label: "Settings", to: "/admin/settings", icon: Settings, adminOnly: true },
    ],
  },
];

interface AdminSidebarProps {
  isAdmin: boolean;
  isSupportAgent: boolean;
  onNavigate: () => void;
  onSignOut: () => void;
  onClose?: () => void;
}

const AdminSidebar = ({
  isAdmin,
  isSupportAgent,
  onNavigate,
  onSignOut,
  onClose,
}: AdminSidebarProps) => (
  <div className="flex h-full flex-col bg-[#111827] text-slate-100">
  <div className="safe-area-top flex min-h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
      <div className="flex items-center gap-2.5">
        <Logo size="sm" showText={false} className="[&_img]:brightness-0 [&_img]:invert" />
        <span className="text-sm font-bold tracking-wide">ROCK<span className="text-emerald-400">CBT</span></span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation"
          className="rounded-md p-2 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>

    <nav aria-label="Admin navigation" className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-5">
      {navigation.map((group) => {
        const items = group.items.filter((item) => isAdmin || !item.adminOnly);
        if (!items.length) return null;
        return (
          <section key={group.label}>
            <h2 className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              {group.label}
            </h2>
            <div className="space-y-1">
              {items.map(({ label, to, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === "/admin"}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex min-h-10 items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors ${
                      isActive
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </section>
        );
      })}
    </nav>

    <div className="shrink-0 border-t border-white/10 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
      <div className="mb-2 flex items-center gap-3 rounded-md px-3 py-2">
        <div className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-emerald-300">
          <Shield className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{isAdmin ? "Administrator" : "Customer care"}</p>
          <p className="text-[11px] text-slate-400">{isSupportAgent && !isAdmin ? "Support access" : "Admin workspace"}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onSignOut}
        className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </button>
    </div>
  </div>
);

const AdminLayout = ({ children }: { children: React.ReactNode }) => {
  const { signOut } = useAuth();
  const { isAdmin, isSupportAgent } = useAdmin();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  const sidebarProps = {
    isAdmin,
    isSupportAgent,
    onNavigate: () => setMobileNavOpen(false),
    onSignOut: () => void signOut(),
  };

  return (
    <div className="min-h-[100dvh] bg-muted/30 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/10 shadow-xl lg:block">
        <AdminSidebar {...sidebarProps} />
      </aside>

      <header className="safe-area-top sticky top-0 z-40 flex min-h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open admin navigation"
          aria-expanded={mobileNavOpen}
          className="rounded-md p-2 text-foreground hover:bg-muted"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="text-sm font-semibold">Admin workspace</span>
      </header>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close admin navigation"
          />
          <aside className="relative h-full w-[min(18rem,85vw)] shadow-2xl">
            <AdminSidebar {...sidebarProps} onClose={() => setMobileNavOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-h-[calc(100dvh-3.5rem)] lg:min-h-[100dvh]">{children}</div>
    </div>
  );
};

export default AdminLayout;
