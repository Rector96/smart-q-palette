import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import AdminRoute from "@/components/AdminRoute";
import ScrollToTop from "@/components/ScrollToTop";
import PageLoader from "@/components/PageLoader";
import AppLayout from "@/components/AppLayout";

const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Referral = lazy(() => import("./pages/Referral"));
const Notifications = lazy(() => import("./pages/Notifications"));
const SelectSubjects = lazy(() => import("./pages/SelectSubjects"));
const PastQuestions = lazy(() => import("./pages/PastQuestions"));
const Exam = lazy(() => import("./pages/Exam"));
const Results = lazy(() => import("./pages/Results"));
const AITutor = lazy(() => import("./pages/AITutor"));
const SavedTutorLessons = lazy(() => import("./pages/SavedTutorLessons"));
const Profile = lazy(() => import("./pages/Profile"));
const AccountSettings = lazy(() => import("./pages/AccountSettings"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogArticle = lazy(() => import("./pages/BlogArticle"));
const LiteratureLanding = lazy(() => import("./pages/LiteratureLanding"));
const ExamPrepLanding = lazy(() => import("./pages/ExamPrepLanding"));
const SharedExamRedirect = lazy(() => import("./pages/SharedExamRedirect"));
const ReferralRedirect = lazy(() => import("./pages/ReferralRedirect"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Library = lazy(() => import("./pages/Library"));
const Reader = lazy(() => import("./pages/Reader"));
const TakeExam = lazy(() => import("./pages/TakeExam"));
const LiveQuiz = lazy(() => import("./pages/LiveQuiz"));
const QuizRoom = lazy(() => import("./pages/QuizRoom"));
const QuizRedirect = lazy(() => import("./pages/QuizRedirect"));

// Admin pages
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminContent = lazy(() => import("./pages/admin/AdminContent"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminLibrary = lazy(() => import("./pages/admin/AdminLibrary"));
const AdminEmail = lazy(() => import("./pages/admin/AdminEmail"));
const AdminReferrals = lazy(() => import("./pages/admin/AdminReferrals"));
const AdminAuditLog = lazy(() => import("./pages/admin/AdminAuditLog"));
const AdminBlog = lazy(() => import("./pages/admin/AdminBlog"));
const AdminBlogEditor = lazy(() => import("./pages/admin/AdminBlogEditor"));

const RouteTransition = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const isFocusRoute =
    location.pathname === "/exam" ||
    location.pathname.startsWith("/exam/") ||
    location.pathname.startsWith("/quiz-room/");

  return (
    <div
      key={location.pathname}
      className={isFocusRoute ? undefined : "route-page-enter"}
    >
      {children}
    </div>
  );
};

const RouteLoadingOverlay = () => {
  const { pathname } = useLocation();
  const isQuizRoute =
    pathname.includes("quiz") || pathname === "/q" || pathname.startsWith("/q/");
  const [showRouteLoader, setShowRouteLoader] = useState(false);

  useLayoutEffect(() => {
    if (isQuizRoute) {
      setShowRouteLoader(false);
      return;
    }

    setShowRouteLoader(true);
    const timeout = window.setTimeout(() => setShowRouteLoader(false), 2000);
    return () => window.clearTimeout(timeout);
  }, [isQuizRoute, pathname]);

  return (
    <AnimatePresence>
      {showRouteLoader && (
        <motion.div
          key="route-page-loader"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[110]"
        >
          <PageLoader />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const queryClient = new QueryClient();

const RouteIndexing = () => {
  const location = useLocation();

  useEffect(() => {
    const indexablePaths = new Set([
      "/",
      "/about",
      "/faq",
      "/contact",
      "/privacy",
      "/terms",
      "/blog",
      "/jamb-cbt-practice",
      "/waec-cbt-practice",
      "/neco-cbt-practice",
    ]);

    // Normalize trailing slashes before applying public-page indexing rules.
    const pathname = location.pathname.replace(/\/+$/, "") || "/";
    const isBlogPage = /^\/blog\/[^/]+$/.test(pathname);
    const isLiteraturePage = /^\/literature\/[^/]+$/.test(pathname);
    const isIndexable = indexablePaths.has(pathname) || isBlogPage || isLiteraturePage;

    let robots = document.querySelector(
      'meta[name="robots"]'
    ) as HTMLMetaElement | null;

    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }

    robots.content = isIndexable
      ? "index, follow"
      : "noindex, nofollow";
  }, [location.pathname]);

  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
                  <RouteIndexing /><AuthProvider>
          <RouteLoadingOverlay />
          <ScrollToTop />
          <Suspense fallback={<PageLoader />}>
            <RouteTransition>
              <Routes>
              {/* Public pages - no bottom nav */}
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/faq" element={<FAQ />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogArticle />} />
              <Route path="/literature/:slug" element={<LiteratureLanding />} />
              <Route path="/jamb-cbt-practice" element={<ExamPrepLanding exam="JAMB" />} />
              <Route path="/waec-cbt-practice" element={<ExamPrepLanding exam="WAEC" />} />
              <Route path="/neco-cbt-practice" element={<ExamPrepLanding exam="NECO" />} />
              <Route path="/s/:code" element={<SharedExamRedirect />} />
              <Route path="/r/:code" element={<ReferralRedirect />} />
              <Route path="/exam/:code" element={<TakeExam />} />
              <Route path="/q/:roomCode" element={<QuizRedirect />} />

              {/* Private pages with bottom nav */}
              <Route path="/dashboard" element={<ProtectedRoute><AppLayout><Dashboard /></AppLayout></ProtectedRoute>} />
              <Route path="/referrals" element={<ProtectedRoute><AppLayout><Referral /></AppLayout></ProtectedRoute>} />
              <Route path="/notifications" element={<ProtectedRoute><AppLayout><Notifications /></AppLayout></ProtectedRoute>} />
              <Route path="/ai-tutor" element={<ProtectedRoute><AppLayout><AITutor /></AppLayout></ProtectedRoute>} />
              <Route path="/saved-lessons" element={<ProtectedRoute><AppLayout><SavedTutorLessons /></AppLayout></ProtectedRoute>} />
              <Route path="/profile" element={<ProtectedRoute><AppLayout><Profile /></AppLayout></ProtectedRoute>} />
              <Route path="/account" element={<ProtectedRoute><AppLayout><AccountSettings /></AppLayout></ProtectedRoute>} />
              <Route path="/select-subjects" element={<ProtectedRoute><AppLayout><SelectSubjects /></AppLayout></ProtectedRoute>} />
              <Route path="/past-questions" element={<ProtectedRoute><PastQuestions /></ProtectedRoute>} />
              <Route path="/past-questions/*" element={<ProtectedRoute><Navigate to="/select-subjects?mode=practice" replace /></ProtectedRoute>} />
              <Route path="/results/:sessionId" element={<ProtectedRoute><Results /></ProtectedRoute>} />
              <Route path="/library" element={<ProtectedRoute><AppLayout><Library /></AppLayout></ProtectedRoute>} />
              <Route path="/reader/:id" element={<ProtectedRoute><Reader /></ProtectedRoute>} />
              
              <Route path="/live-quiz" element={<ProtectedRoute><AppLayout><LiveQuiz /></AppLayout></ProtectedRoute>} />
              <Route path="/quiz-room/:roomCode" element={<ProtectedRoute><QuizRoom /></ProtectedRoute>} />


              {/* Focus mode - no nav at all */}
              <Route path="/exam" element={<ProtectedRoute><Exam /></ProtectedRoute>} />

              {/* Admin routes */}
              <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
              <Route path="/admin/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
              <Route path="/admin/payments" element={<AdminRoute><AdminPayments /></AdminRoute>} />
              <Route path="/admin/content" element={<AdminRoute><AdminContent /></AdminRoute>} />
              <Route path="/admin/settings" element={<AdminRoute><AdminSettings /></AdminRoute>} />
              <Route path="/admin/library" element={<AdminRoute><AdminLibrary /></AdminRoute>} />
              <Route path="/admin/email" element={<AdminRoute><AdminEmail /></AdminRoute>} />
              <Route path="/admin/referrals" element={<AdminRoute><AdminReferrals /></AdminRoute>} />
              <Route path="/admin/audit" element={<AdminRoute><AdminAuditLog /></AdminRoute>} />
              <Route path="/admin/blog" element={<AdminRoute><AdminBlog /></AdminRoute>} />
              <Route path="/admin/blog/new" element={<AdminRoute><AdminBlogEditor /></AdminRoute>} />
              <Route path="/admin/blog/:id/edit" element={<AdminRoute><AdminBlogEditor /></AdminRoute>} />
              <Route path="*" element={<NotFound />} />
              </Routes>
            </RouteTransition>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
