import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { WORLDS, type WorldId } from "../../data/threeWorlds";
import { AnatomyFigure } from "../ui/AnatomyFigure";
import { CardboardButton } from "../ui/CardboardButton";
import { PushButton } from "../ui/PushButton";
import { FIGURES, usePartInfo, type FigureParam } from "./figureParts";
import type { LocalWorlds } from "./useLocalWorlds";

interface FigureLabProps {
  param: FigureParam;
  /** The world chosen on the table; the figure follows it. */
  world: WorldId;
  /** The figure's own world buttons report back here. */
  onWorld: (world: WorldId) => void;
  local: LocalWorlds;
  /** Grows each time the experiment should run; the first prediction already asks for one. */
  run: number;
  onRun: () => void;
  /** More actions for the same row (e.g. predict again). */
  children?: ReactNode;
}

const isWorld = (value: string | undefined): value is WorldId => value === "earth" || value === "moon" || value === "mars";

/**
 * The Learn experiment on its isometric Anatomy figure, as it was built, plus a guided layer: the
 * copper button runs the figure's own experiment, and numbered pins on three parts of the machine
 * open a short scientific note with the number of the world the figure shows.
 */
export function FigureLab({ param, world, onWorld, local, run, onRun, children }: FigureLabProps) {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());
  const setup = FIGURES[param];
  const partInfo = usePartInfo(local);
  const hintId = useId();
  const popId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const pinEls = useRef<(HTMLButtonElement | null)[]>([]);
  const [doc, setDoc] = useState<Document | null>(null);
  const [shown, setShown] = useState<WorldId>(world);
  // The first note starts open, so the guide teaches from the first moment.
  const [open, setOpen] = useState<number | null>(0);
  // A pin opened a note: once it is drawn, bring it into view if it fell outside the screen.
  const revealPop = useRef(false);
  const popRef = useCallback(
    (el: HTMLElement | null) => {
      if (!el || !revealPop.current) return;
      revealPop.current = false;
      const box = el.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) el.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    },
    [reduceMotion],
  );

  const onWorldRef = useRef(onWorld);
  onWorldRef.current = onWorld;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const runRef = useRef(run);
  // Predicting already asked for a run: do it as soon as the figure is ready.
  const pendingRun = useRef(run > 0);

  const onReady = useCallback((next: Document | null) => setDoc(next), []);

  const press = useCallback(() => {
    doc?.querySelector<HTMLButtonElement>(setup.action)?.click();
  }, [doc, setup.action]);

  useEffect(() => {
    if (run === runRef.current) return;
    runRef.current = run;
    if (doc) press();
    else pendingRun.current = true;
  }, [run, doc, press]);

  useEffect(() => {
    if (!doc || !pendingRun.current) return;
    pendingRun.current = false;
    press();
  }, [doc, press]);

  // Follow the figure's own world buttons, so the notes speak about the world it shows.
  useEffect(() => {
    if (!doc) return;
    const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>("[data-world]"));
    const read = () => {
      const pressed = buttons.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.world;
      if (!isWorld(pressed)) return;
      setShown(pressed);
      onWorldRef.current(pressed);
    };
    read();
    const observer = new MutationObserver(read);
    buttons.forEach((b) => observer.observe(b, { attributes: true, attributeFilter: ["aria-pressed"] }));
    return () => observer.disconnect();
  }, [doc]);

  // Pins ride on their parts while the figure moves (the jump marker climbs, the balloon grows).
  // Positions are written straight to the DOM, and only while the figure is on screen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!doc || !stage) return;
    let raf = 0;
    const place = () => {
      const column = WORLDS.indexOf(shownRef.current);
      setup.parts.forEach((part, i) => {
        const pin = pinEls.current[i];
        if (!pin) return;
        const box = doc.querySelector(part.anchor(column))?.getBoundingClientRect();
        if (!box || (box.width === 0 && box.height === 0)) {
          pin.style.visibility = "hidden";
          return;
        }
        pin.style.visibility = "visible";
        pin.style.transform = `translate3d(${box.left + box.width / 2}px, ${box.top + box.height / 2}px, 0) translate(-50%, -50%)`;
      });
      raf = requestAnimationFrame(place);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const visibility =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
              if (!raf) raf = requestAnimationFrame(place);
            } else stop();
          });
    if (visibility) visibility.observe(stage);
    else raf = requestAnimationFrame(place);
    return () => {
      stop();
      visibility?.disconnect();
    };
  }, [doc, setup]);

  const toggle = (index: number) => setOpen((current) => (current === index ? null : index));
  const pinTap = (index: number) => {
    revealPop.current = open !== index;
    toggle(index);
  };
  const info = open === null ? null : partInfo(param, setup.parts[open].id, shown);

  return (
    // The figure column hugs the drawing (760 px at most), so the guide takes the rest of the row.
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,49rem)_minmax(20rem,1fr)] lg:gap-6">
      {/* The guide, sticky beside the drawing. On a phone it wraps the drawing instead: the
          actions above it, the parts and their notes below it. */}
      <div className="contents lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
        <div className="order-1 flex flex-wrap items-center gap-3">
          <PushButton tone="copper" onClick={onRun} className="!min-h-12 !px-6">
            {t(`lab.params.${param}.action`)}
          </PushButton>
          {children}
        </div>
        <div className="order-3 flex flex-col gap-4">
          <p id={hintId} className="text-base leading-relaxed text-content-muted">
            {t("lab.figure.hint")}
          </p>
          <ol aria-label={t("lab.figure.parts")} aria-describedby={hintId} className="flex flex-wrap gap-2 lg:flex-col lg:items-start">
            {setup.parts.map((part, i) => (
              <li key={part.id}>
                <CardboardButton
                  tone={open === i ? "active" : "card"}
                  aria-expanded={open === i}
                  aria-controls={popId}
                  onClick={() => toggle(i)}
                  className="!justify-start text-left"
                >
                  <span className="font-bold tabular-nums">{i + 1}</span>
                  {t(`lab.figure.${param}.${part.id}.title`)}
                </CardboardButton>
              </li>
            ))}
          </ol>
          <AnimatePresence mode="wait">
            {info && open !== null && (
              <motion.section
                key={`${param}-${open}-${shown}`}
                ref={popRef}
                id={popId}
                aria-live="polite"
                aria-label={info.title}
                className="ckepi-liquid rounded-[1.5rem] p-4 sm:p-5"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
                transition={{ type: "spring", stiffness: 340, damping: 30 }}
              >
                <p className="text-lg font-bold leading-snug text-content">
                  <span className="tabular-nums text-accent">{open + 1}</span> {info.title}
                </p>
                <p className="mt-1 text-xl font-bold leading-snug tabular-nums text-accent sm:text-2xl">{info.value}</p>
                {info.lines.map((line) => (
                  <p key={line} className="mt-2 text-base leading-relaxed text-content">
                    {line}
                  </p>
                ))}
                <p className="mt-3 text-xs leading-snug text-content-muted">
                  {t("lab.sources.label")}: {info.sources.map((s) => t(`lab.sources.${s}`)).join("; ")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CardboardButton onClick={() => setOpen((open + 1) % setup.parts.length)}>{t("lab.figure.next")}</CardboardButton>
                  <CardboardButton onClick={() => setOpen(null)}>{t("lab.figure.close")}</CardboardButton>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* The figure as it was built, with the numbered pins on top. */}
      <div ref={stageRef} className="relative order-2 lg:col-start-1 lg:row-start-1">
        <AnatomyFigure name={setup.name} world={world} title={t(`lab.params.${param}.tab`)} onReady={onReady} />
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden="true">
          {setup.parts.map((part, i) => (
            <button
              key={part.id}
              ref={(el) => {
                pinEls.current[i] = el;
              }}
              type="button"
              tabIndex={-1}
              onClick={() => pinTap(i)}
              className="group pointer-events-auto invisible absolute left-0 top-0 flex h-11 w-11 items-center justify-center"
            >
              <span
                className={`absolute h-6 w-6 rounded-full bg-ckepi-copper/60 sm:h-8 sm:w-8 ${open === i ? "opacity-0" : "motion-safe:animate-[ping_2.4s_cubic-bezier(0,0,0.2,1)_infinite]"}`}
              />
              <span
                className={`relative flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums shadow-lg ring-2 transition-transform duration-200 group-hover:scale-110 sm:h-8 sm:w-8 sm:text-sm ${
                  open === i ? "scale-110 bg-ckepi-salt text-ckepi-space ring-ckepi-copper" : "bg-ckepi-copper text-ckepi-space ring-ckepi-salt"
                }`}
              >
                {i + 1}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
