import BottomNav from "@/components/BottomNav";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import DesktopSidebar from "@/components/DesktopSidebar";

const AppLayout = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const isExamPage = location.pathname === "/exam";

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-background">
      <div className="flex min-h-[100dvh]">
        {!isExamPage && <DesktopSidebar />}
        <div className={cn("min-w-0 min-h-[100dvh] flex-1 lg:pb-0", isExamPage ? "pb-0" : "pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]")}>
          {children}
        </div>
      </div>
      <div className="lg:hidden">
        <BottomNav />
      </div>
    </div>
  );
};

export default AppLayout;
