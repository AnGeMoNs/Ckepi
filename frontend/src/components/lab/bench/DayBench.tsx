import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { WORLD_FACTS, WORLDS, type WorldId } from "../../../data/threeWorlds";
import { useNumberFormat } from "../../expedition/format";
import { CardboardButton } from "../../ui/CardboardButton";
import { PushButton } from "../../ui/PushButton";
import { createBench, type BenchData, type BenchFrame, type BenchHandle } from "./benchScene";

interface DayBenchProps {
  /** The world whose card is open: its pedestal gets the copper ring. */
  selected: WorldId;
  /** Grows each time the clock should run; the first prediction already asks for one. */
  run: number;
  onRun: () => void;
  /** The flat version, for browsers that cannot draw 3D. */
  fallback: ReactNode;
  /** More actions for the same row (e.g. predict again). */
  children?: ReactNode;
}

/** NSSDCA values never change at runtime: build the scene data once. */
const DATA: BenchData = {
  solarDayH: { earth: WORLD_FACTS.earth.solarDayH.value, moon: WORLD_FACTS.moon.solarDayH.value, mars: WORLD_FACTS.mars.solarDayH.value },
  obliquityDeg: { earth: WORLD_FACTS.earth.obliquityDeg.value, moon: WORLD_FACTS.moon.obliquityDeg.value, mars: WORLD_FACTS.mars.obliquityDeg.value },
};

/**
 * The length of the day on a 3D turntable: three globes spin against the same Earth clock. Drag to
 * turn the table, run the clock with the copper button, and tap a world's label for its science.
 */
export function DayBench({ selected, run, onRun, fallback, children }: DayBenchProps) {
  const { t } = useTranslation();
  const fmt = useNumberFormat();
  const reduceMotion = Boolean(useReducedMotion());
  const hintId = useId();
  const popId = useId();
  const canvasHost = useRef<HTMLDivElement>(null);
  const engine = useRef<BenchHandle | null>(null);
  const chipEls = useRef<Partial<Record<WorldId, HTMLButtonElement | null>>>({});
  const liveEls = useRef<Partial<Record<WorldId, HTMLSpanElement | null>>>({});
  const clockEl = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  const [pop, setPop] = useState<WorldId | null>(null);

  const name = (w: WorldId) => t(`lab.worlds.${w}.name`);
  const hours = (h: number) => `${fmt(h, h < 100 ? 1 : 0)} ${t("lab.units.h")}`;
  const value = (w: WorldId) => hours(DATA.solarDayH[w]);
  const science = (w: WorldId) => [t("lab.params.day.length", { v: hours(DATA.solarDayH[w]) }), t(`lab.bench.day.${w}`)];

  // Each frame the scene says where the labels go and how many days each world has turned.
  // Written straight to the DOM so React does not render 60 times a second.
  const paint = useRef<(frame: BenchFrame) => void>(() => undefined);
  paint.current = (frame) => {
    for (const w of WORLDS) {
      const chip = chipEls.current[w];
      const at = frame.chips[w];
      if (chip) {
        if (at) {
          chip.style.transform = `translate3d(${at.x}px, ${at.y}px, 0) translate(-50%, -100%)`;
          chip.style.visibility = "visible";
        } else {
          chip.style.visibility = "hidden";
        }
      }
      const liveEl = liveEls.current[w];
      const v = frame.live[w];
      if (liveEl) {
        const text = v === null ? "" : t("lab.bench.day.live", { n: fmt(v, v < 10 ? 2 : 1) });
        if (liveEl.textContent !== text) liveEl.textContent = text;
        liveEl.hidden = v === null;
      }
    }
    const clock = clockEl.current;
    if (clock) {
      const text = frame.clockH === null ? "" : t("lab.bench.day.clock", { h: fmt(frame.clockH, 0) });
      if (clock.textContent !== text) clock.textContent = text;
      clock.hidden = frame.clockH === null;
    }
  };

  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const runRef = useRef(run);

  useEffect(() => {
    const host = canvasHost.current;
    if (!host) return;
    let handle: BenchHandle;
    try {
      handle = createBench({ host, data: DATA, selected: selectedRef.current, reduceMotion, onFrame: (frame) => paint.current(frame) });
    } catch {
      setFailed(true);
      return;
    }
    engine.current = handle;
    // Predicting already asked for a run: start right away.
    if (runRef.current > 0) handle.run();
    return () => {
      handle.dispose();
      engine.current = null;
    };
  }, [reduceMotion]);

  useEffect(() => {
    if (run === runRef.current) return;
    runRef.current = run;
    engine.current?.run();
  }, [run]);

  useEffect(() => {
    engine.current?.setSelected(selected);
  }, [selected]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setPop(null);
      return;
    }
    if (event.target !== event.currentTarget) return;
    const step = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] } as const;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const [yaw, pitch] = step[event.key];
      engine.current?.nudge(yaw, pitch);
    }
  };

  const actions = (
    <div className="flex flex-wrap items-center gap-3">
      <PushButton tone="copper" onClick={onRun} className="!min-h-12 !px-6">
        {t("lab.params.day.action")}
      </PushButton>
      {!failed && (
        <>
          <CardboardButton onClick={() => engine.current?.spin()}>{t("lab.bench.spin")}</CardboardButton>
          <CardboardButton onClick={() => engine.current?.reset()}>{t("lab.bench.reset")}</CardboardButton>
        </>
      )}
      {children}
    </div>
  );

  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-content-muted">{t("lab.bench.flat")}</p>
        {fallback}
        {actions}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        className="ckepi-bench relative h-[24rem] overflow-hidden rounded-[1.75rem] sm:h-[28rem] lg:h-[32rem] 2xl:h-[38rem]"
        role="group"
        tabIndex={0}
        aria-label={t("lab.bench.label", { param: t("lab.params.day.tab") })}
        aria-describedby={hintId}
        onKeyDown={onKeyDown}
      >
        <div ref={canvasHost} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

        <span
          ref={clockEl}
          hidden
          className="ckepi-liquid pointer-events-none absolute left-3 top-3 z-10 rounded-full px-4 py-2 text-sm font-bold tabular-nums text-content sm:left-4 sm:top-4 sm:text-base"
        />

        {WORLDS.map((w) => (
          <button
            key={w}
            ref={(el) => {
              chipEls.current[w] = el;
            }}
            type="button"
            onClick={() => setPop((open) => (open === w ? null : w))}
            aria-expanded={pop === w}
            aria-controls={popId}
            aria-label={`${t("lab.bench.openPop", { world: name(w) })}: ${value(w)}`}
            className={`${pop === w ? "ckepi-cardboard ckepi-cardboard-active" : "ckepi-cardboard"} invisible absolute left-0 top-0 z-10 flex min-h-11 w-max max-w-[7.5rem] flex-col items-center rounded-2xl px-3 py-1.5 text-center leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:max-w-[12rem] sm:px-4`}
          >
            <span className="text-xs font-bold sm:text-sm">{name(w)}</span>
            <span className="text-xs font-semibold tabular-nums sm:text-sm">{value(w)}</span>
            <span
              ref={(el) => {
                liveEls.current[w] = el;
              }}
              hidden
              className="text-[0.7rem] font-bold tabular-nums opacity-80 sm:text-xs"
            />
          </button>
        ))}

        <AnimatePresence>
          {pop && (
            <motion.section
              key={pop}
              id={popId}
              aria-live="polite"
              aria-label={name(pop)}
              className="ckepi-liquid absolute inset-x-3 bottom-3 z-20 rounded-[1.5rem] p-4 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[25rem] sm:p-5"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
            >
              <p className="text-lg font-bold leading-snug text-content">
                {name(pop)} · <span className="tabular-nums text-accent">{value(pop)}</span>
              </p>
              {science(pop).map((line) => (
                <p key={line} className="mt-2 text-base leading-relaxed text-content">
                  {line}
                </p>
              ))}
              <p className="mt-3 text-xs leading-snug text-content-muted">
                {t("lab.sources.label")}: {t(`lab.sources.${WORLD_FACTS[pop].solarDayH.source}`)}
              </p>
              <CardboardButton className="mt-3" onClick={() => setPop(null)}>
                {t("lab.bench.close")}
              </CardboardButton>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {actions}
      <p id={hintId} className="text-sm text-content-muted">
        {t("lab.bench.hint")}
      </p>
    </div>
  );
}
