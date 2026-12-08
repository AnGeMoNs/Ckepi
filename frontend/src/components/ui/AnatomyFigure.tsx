import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export type FigureName = "slope-machine" | "gravity-bench" | "pressure-chamber" | "weather-station" | "terrain-models";

type FigureWorld = "earth" | "moon" | "mars";

interface AnatomyFigureProps {
  name: FigureName;
  title: string;
  /** World to show when the figure has a world selector (`?world=` and its `[data-world]` buttons). */
  world?: FigureWorld;
  className?: string;
  /** Called after each load with the figure's document; null when the page cannot be read. */
  onReady?: (doc: Document | null) => void;
}

/** The figure's document, when it is a same-origin page that has finished loading. */
function loadedDocument(frame: HTMLIFrameElement): Document | null {
  const doc = frame.contentDocument;
  return doc && doc.readyState === "complete" && doc.URL !== "about:blank" ? doc : null;
}

/** Presses the figure's own world button, so its state and motion carry on without a reload. */
function pressWorld(doc: Document, world: FigureWorld): boolean {
  const button = doc.querySelector<HTMLButtonElement>(`[data-world="${world}"]`);
  if (!button) return false;
  if (button.getAttribute("aria-pressed") !== "true") button.click();
  return true;
}

/**
 * Interactive isometric figure built with the open-source Anatomy skill (MIT), drawn by code from
 * real values. Each language has its own self-contained page in /public/figures.
 */
export function AnatomyFigure({ name, title, world, className = "min-h-[34rem]", onReady }: AnatomyFigureProps) {
  const { i18n } = useTranslation();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const lang = i18n.language.slice(0, 2);
  const file = `${name}-${lang === "pt" || lang === "en" ? lang : "es"}.html`;
  // The world only goes in the address for the first load; later changes press its button.
  const [startWorld, setStartWorld] = useState(world);
  const worldRef = useRef(world);
  worldRef.current = world;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  // Same-origin page: grow the frame to the figure's real height so its controls are never cut off.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let observer: ResizeObserver | null = null;
    const fit = () => {
      const doc = el.contentDocument;
      const root = doc?.documentElement;
      if (doc && root) {
        el.style.height = `${root.scrollHeight}px`;
        observer?.disconnect();
        observer = new ResizeObserver(() => {
          el.style.height = `${root.scrollHeight}px`;
        });
        observer.observe(root);
        if (worldRef.current) pressWorld(doc, worldRef.current);
      }
      readyRef.current?.(doc ?? null);
    };
    el.addEventListener("load", fit);
    // A cached page can finish loading before this effect runs.
    if (loadedDocument(el)) fit();
    return () => {
      el.removeEventListener("load", fit);
      observer?.disconnect();
    };
  }, [file, startWorld]);

  useEffect(() => {
    const el = frame.current;
    if (!el || !world) return;
    const doc = loadedDocument(el);
    if (doc) {
      if (!pressWorld(doc, world)) setStartWorld(world);
    } else if (el.contentDocument === null) {
      // Not readable (another origin): fall back to reloading at the new world.
      setStartWorld(world);
    }
    // Still loading: the load handler presses the latest world.
  }, [world]);

  return (
    <iframe
      ref={frame}
      key={`${file}-${startWorld ?? ""}`}
      src={`/figures/${file}${startWorld ? `?world=${startWorld}` : ""}`}
      title={title}
      className={`w-full rounded-3xl border-0 bg-ckepi-space ${className}`}
    />
  );
}

/**
 * Whether the figure page exists: null while checking, then true or false. In dev the SPA fallback
 * answers missing files with the app's index.html, so the check looks for the app root instead of
 * trusting the status code.
 */
export function useFigureAvailable(name: FigureName): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/figures/${name}-es.html`, { signal: controller.signal })
      .then(async (res) => setAvailable(res.ok && !(await res.text()).includes('id="root"')))
      .catch(() => {
        if (!controller.signal.aborted) setAvailable(false);
      });
    return () => controller.abort();
  }, [name]);
  return available;
}
