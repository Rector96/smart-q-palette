import { motion, useReducedMotion } from "framer-motion";
import logoImg from "@/assets/logo.webp";

const PageLoader = () => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading ROCKCBT"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background"
    >
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, ease: "easeOut" }}
        className="flex flex-col items-center gap-4"
      >
        <motion.img
          src={logoImg}
          alt=""
          width={120}
          height={120}
          className="h-16 w-16 object-contain md:h-[120px] md:w-[120px]"
          animate={shouldReduceMotion ? { scale: 1 } : { scale: [1, 1.05, 1] }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        />
        <div aria-hidden="true" className="flex gap-1.5 mt-2">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="h-2 w-2 rounded-full bg-primary"
              animate={shouldReduceMotion ? { opacity: 1 } : { opacity: [0.3, 1, 0.3] }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 1, repeat: Infinity, delay: i * 0.2 }}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
};

export default PageLoader;
