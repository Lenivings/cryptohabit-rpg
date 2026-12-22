import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/tektur/wght.css";
import "@fontsource/press-start-2p";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/manrope";
import "../index.css";
import MotionSandbox from "./MotionSandbox";

// точка входа песочницы анимаций, как main.tsx у приложения
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionSandbox />
  </StrictMode>,
);