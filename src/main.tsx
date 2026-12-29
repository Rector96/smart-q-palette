import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

const AppRoot = () => {
  useLayoutEffect(() => {
    document.documentElement.classList.remove("app-booting");
  }, []);

  return <App />;
};

createRoot(document.getElementById("root")!).render(<AppRoot />);
