import { useEffect } from "react";

export function useWorkspaceViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    const compact = window.matchMedia("(width < 1024px)");
    const update = () => {
      const active = compact.matches && Math.abs(viewport.scale - 1) < 0.01;
      const height = active ? `${viewport.height}px` : "";
      root.style.setProperty("--workspace-viewport-height", height);
      root.style.setProperty("--workspace-viewport-top", active ? `${viewport.offsetTop}px` : "");
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    compact.addEventListener("change", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      compact.removeEventListener("change", update);
      root.style.removeProperty("--workspace-viewport-height");
      root.style.removeProperty("--workspace-viewport-top");
    };
  }, []);
}
