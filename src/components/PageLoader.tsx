import { motion, useReducedMotion } from "framer-motion";
import { useLocation } from "react-router-dom";
import logoImg from "@/assets/logo.webp";

const PageLoader = () => {
  const shouldReduceMotion = useReducedMotion();
  const { pathname } = useLocation();
  const isQuizRoute =
    pathname.includes("quiz") || pathname === "/q" || pathname.startsWith("/q/");

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading ROCKCBT"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-blue-700 via-blue-600 to-blue-800"
    >
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, ease: "easeOut" }}
        className="flex flex-col items-center gap-4"
      >
        <div className="relative">
          <motion.div
            animate={shouldReduceMotion || isQuizRoute ? { y: 0 } : { y: [0, -12, 0] }}
            transition={shouldReduceMotion || isQuizRoute
              ? { duration: 0 }
              : { duration: 0.8, repeat: Infinity, ease: "easeInOut" }}
            className="relative z-10 rounded-[1.75rem] bg-white p-3 shadow-xl shadow-blue-950/25 ring-1 ring-white/70"
          >
            <img
              src={logoImg}
              alt=""
              width={120}
              height={120}
              className="h-16 w-16 object-contain md:h-[120px] md:w-[120px]"
            />
          </motion.div>
          {!isQuizRoute && (
            <motion.span
              aria-hidden="true"
              className="absolute -bottom-2 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-blue-950/45 blur-[2px]"
              animate={shouldReduceMotion ? { scaleX: 1, opacity: 0.4 } : { scaleX: [1, 0.65, 1], opacity: [0.4, 0.15, 0.4] }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.8, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
        </div>
        {isQuizRoute && (
          <div aria-hidden="true" className="relative mt-1 flex h-8 w-12 justify-center">
            <motion.span
              className="relative z-10 h-3 w-3 rounded-full bg-white shadow-lg shadow-blue-950/40"
              animate={shouldReduceMotion ? { y: 0 } : { y: [0, -15, 0] }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.75, repeat: Infinity, ease: "easeInOut" }}
            />
            <motion.span
              className="absolute bottom-0 h-1.5 w-8 rounded-full bg-blue-950/40 blur-[1px]"
              animate={shouldReduceMotion ? { scaleX: 1, opacity: 0.4 } : { scaleX: [1, 0.65, 1], opacity: [0.45, 0.18, 0.45] }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.75, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
        )}
        <p className="text-sm font-semibold tracking-wide text-white">Loading ROCKCBT</p>
      </motion.div>
    </div>
  );
};

export default PageLoader;
