import type { ReactNode } from "react";
import studentReading from "@/assets/student-reading.webp";

export const StudyRoomBackground = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-gradient-to-br from-sky-100 via-blue-50 to-amber-100">
    <div className="absolute bottom-0 h-[22%] w-full border-t border-amber-200/70 bg-gradient-to-b from-amber-100/50 to-amber-200/70" />
    <div className="absolute right-[6%] top-24 h-24 w-20 rounded-2xl border-[6px] border-white/80 bg-gradient-to-br from-sky-100/90 via-sky-200/70 to-amber-100/80 opacity-60 shadow-xl sm:h-32 sm:w-28 lg:left-[8%] lg:right-auto lg:top-[9%] lg:h-[34%] lg:w-44 lg:rounded-[2rem] lg:border-[10px] lg:opacity-100">
      <div className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 bg-white/80" />
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-white/80" />
    </div>
    <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/50 blur-3xl" />
  </div>
);

const StudyRoomScene = ({ children }: { children: ReactNode }) => (
  <div className="relative isolate flex min-h-[100dvh] items-center justify-center overflow-x-clip px-4 py-5 sm:px-6 sm:py-8">
    <StudyRoomBackground />
    <div className="relative z-10 grid w-full max-w-5xl items-center gap-2 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-10">
      <div className="flex justify-center lg:justify-end">
        <img
          src={studentReading}
          alt="Student reading in a study room"
          width={800}
          height={800}
          decoding="async"
          className="h-28 w-auto max-w-[68vw] object-contain drop-shadow-xl sm:h-36 md:h-44 lg:h-auto lg:max-h-[70vh] lg:w-full lg:max-w-xl"
        />
      </div>
      {children}
    </div>
  </div>
);

export default StudyRoomScene;
