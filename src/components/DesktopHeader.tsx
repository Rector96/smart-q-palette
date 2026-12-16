import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Crown, ChevronDown, Shield, UserRound, Headset, LogOut } from "lucide-react";
import { useAdmin } from "@/hooks/useAdmin";
import NotificationBell from "@/components/NotificationBell";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import Logo from "@/components/Logo";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

interface DesktopHeaderProps {
  profileName: string | null;
  isPro: boolean;
  mobileLeadingContent?: ReactNode;
}

const DesktopHeader = ({ profileName, isPro, mobileLeadingContent }: DesktopHeaderProps) => {
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const metadataName = user?.user_metadata?.full_name;
  const displayName = profileName?.trim()
    || (typeof metadataName === "string" ? metadataName.trim() : "")
    || user?.email?.split("@")[0]
    || "Student";
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "S";
  const avatarUrl = user?.user_metadata?.avatar_url;
  const avatarSrc = typeof avatarUrl === "string" && avatarUrl.length > 0 ? avatarUrl : undefined;
  const { isAdmin } = useAdmin();

  return (
    <header className="safe-area-top sticky top-0 z-50 flex h-14 w-full items-center justify-between border-b border-border bg-background/95 px-3 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-background/85 sm:px-5 lg:px-6 xl:h-[60px]">
      {mobileLeadingContent ? (
        <>
          <div className="hidden min-w-0 items-center gap-2 sm:gap-4 lg:flex">
            <Logo size="sm" showText />
            <Link to="/blog" className="ml-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 sm:ml-3 sm:text-sm">Blog</Link>
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">Learn · Practise · Earn</span>
          </div>
          <div className="flex min-w-0 items-center lg:hidden">{mobileLeadingContent}</div>
        </>
      ) : (
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Logo size="sm" showText />
          <Link to="/blog" className="ml-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 sm:ml-3 sm:text-sm">Blog</Link>
          <span className="hidden text-xs font-medium text-muted-foreground sm:inline">Learn · Practise · Earn</span>
        </div>
      )}
      <div className="flex items-center gap-2 sm:gap-3">
        <NotificationBell />
        {isPro && <Badge variant="default" className="hidden h-6 gap-1 border-primary/20 bg-primary/10 text-xs text-primary sm:inline-flex"><Crown className="h-3 w-3" /> Pro</Badge>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open profile menu" aria-haspopup="menu" className="relative h-10 w-10 shrink-0 rounded-full border border-border bg-background p-0 shadow-sm transition hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary">
              <Avatar className="h-full w-full border border-border">
                {avatarSrc && <AvatarImage src={avatarSrc} alt="" className="object-cover" loading="eager" decoding="async" />}
                <AvatarFallback className="bg-gradient-to-br from-primary/20 via-primary/10 to-secondary text-sm font-bold text-primary">
                  {avatarInitials}
                </AvatarFallback>
              </Avatar>
              <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground"><ChevronDown className="h-2.5 w-2.5" /></span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="z-[70] w-[min(16rem,calc(100vw-1.5rem))] rounded-xl p-2">
            {isAdmin && (
              <DropdownMenuItem onClick={() => navigate("/admin")}>
                <Shield className="mr-2 h-4 w-4" />Admin Dashboard
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className="min-h-10 rounded-lg" onClick={() => navigate("/profile")}><UserRound className="mr-2 h-4 w-4" />Profile & account</DropdownMenuItem>
            <DropdownMenuItem className="min-h-10 rounded-lg" onClick={() => navigate("/contact")}><Headset className="mr-2 h-4 w-4" />Contact & support</DropdownMenuItem>
            <DropdownMenuItem className="min-h-10 rounded-lg" onClick={() => signOut()}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
};

export default DesktopHeader;
