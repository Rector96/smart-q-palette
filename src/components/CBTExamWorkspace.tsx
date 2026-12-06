import type { HTMLAttributes, ReactNode } from "react";

/** Shared responsive workspace frame used by standard and assigned CBT exams. */
type CBTExamWorkspaceProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

export default function CBTExamWorkspace({ children, className = "", ...props }: CBTExamWorkspaceProps) {
  return (
    <div {...props} className={[
      "exam-workspace flex-1 min-w-0",
      className,
    ].filter(Boolean).join(" ")}>
      {children}
    </div>
  );
}
