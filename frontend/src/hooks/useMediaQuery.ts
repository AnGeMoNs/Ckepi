import { useSyncExternalStore } from "react";

/**
 * Large-screen (TV) layout: the same 1024 px as Tailwind's `lg`/`xl` screens in
 * tailwind.config.ts, so an iPad in landscape renders what a TV or laptop renders.
 */
export const LARGE_SCREEN_QUERY = "(min-width: 1024px)";

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    () => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return false;
      }
      return window.matchMedia(query).matches;
    },
    () => false
  );
}
