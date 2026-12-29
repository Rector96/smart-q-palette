import { motion, useReducedMotion } from "framer-motion";
import logoImg from "@/assets/logo.webp";

const PageLoader = () => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading"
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
            animate={shouldReduceMotion ? { y: 0 } : { y: [0, -12, 0] }}
            transition={shouldReduceMotion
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
        </div>
      </motion.div>
    </div>
  );
};

export default PageLoader;
