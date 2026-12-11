
import { createElement } from "react";

// Used only by the SEO prerender script. The real app continues to use React Router.
export function useNavigate() {
  return () => {};
}

export function Link({ to, ...props }) {
  const href = typeof to === "string" ? to : to?.pathname ?? "/";
  return createElement("a", { ...props, href });
}
