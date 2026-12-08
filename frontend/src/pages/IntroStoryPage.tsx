import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { CopernicusNotice } from "../components/ui/CopernicusNotice";
import { PushButton } from "../components/ui/PushButton";
import { useSpeech } from "../hooks/useSpeech";
import { PaperCutBackground, type PaperCutScene } from "../components/ui/PaperCutBackground";

const STEPS: { key: string; scene: PaperCutScene }[] = [
  { key: "problem", scene: "el-problema" },
  { key: "whatItDoes", scene: "que-hace-ckepi" },
  { key: "finding", scene: "el-hallazgo" },
  { key: "limits", scene: "el-limite-honesto" },
];

interface IntroStoryPageProps {
  onEnter: () => void;
}

export function IntroStoryPage({ onEnter }: IntroStoryPageProps) {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const { available: canSpeak, speaking, problem: voiceProblem, speak, stop } = useSpeech();
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    stop();
  }, [index, stop]);

  const go = (next: number) => {
    if (next < 0 || next >= STEPS.length) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  };

  const toggleSpeech = () => {
    if (speaking) {
      stop();
      return;
    }
    speak([t(`story.${step.key}.title`), t(`story.${step.key}.body`)].join(". "));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "ArrowRight") go(index + 1);
    if (event.key === "ArrowLeft") go(index - 1);
  };

  const offset = reduceMotion ? 0 : 48;

  return (
    <main
      id="main-content"
      onKeyDown={onKeyDown}
      className="relative min-h-[100svh] bg-ckepi-space text-ckepi-salt"
    >
      <PaperCutBackground key={step.scene} scene={step.scene} className="min-h-[100svh]">
        <div className="mx-auto flex min-h-[100svh] max-w-3xl flex-col px-4 pb-16 pt-4 sm:px-6">
          {/* Progress + skip */}
          <div className="flex items-center justify-between gap-3">
            <ol className="flex gap-2" aria-label={t("story.progressLabel")}>
              {STEPS.map((s, i) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index ? "step" : undefined}
                    aria-label={t("story.goToStep", { n: i + 1, total: STEPS.length })}
                    className="flex min-h-11 min-w-11 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ckepi-copper"
                  >
                    <span
                      className={`block h-2 rounded-full transition-all ${
                        i === index ? "w-8 bg-ckepi-copper" : "w-2 bg-ckepi-salt/50"
                      }`}
                    />
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              onClick={onEnter}
              className="min-h-11 whitespace-nowrap rounded-full border border-ckepi-salt/30 bg-ckepi-space/70 px-4 text-sm font-medium backdrop-blur-sm transition hover:bg-ckepi-space/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ckepi-copper"
            >
              {t("story.skip")}
            </button>
          </div>

          {/* One idea per screen */}
          <div className="flex flex-1 items-center">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.section
                key={step.key}
                custom={direction}
                initial={{ opacity: 0, x: direction * offset }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -offset }}
                transition={{ type: "spring", stiffness: 160, damping: 24 }}
                className="ckepi-paper-copy w-full"
                aria-live="polite"
              >
                <p className="text-sm font-semibold uppercase tracking-widest text-ckepi-copper">
                  {t("story.stepOf", { n: index + 1, total: STEPS.length })}
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 text-2xl font-bold leading-tight focus:outline-none sm:text-4xl"
                >
                  {t(`story.${step.key}.title`)}
                </h1>
                <p className="mt-4 text-lg leading-relaxed sm:text-xl">{t(`story.${step.key}.body`)}</p>
                {step.key === "finding" && (
                  <>
                    <p className="mt-4 rounded-lg border border-ckepi-salt/25 px-3 py-2 text-sm text-ckepi-salt/90">
                      {t("story.finding.source")}
                    </p>
                    <CopernicusNotice tone="onDark" className="mt-2" />
                  </>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <PushButton tone="ink" onClick={() => go(index - 1)} disabled={index === 0}>
                    {t("story.back")}
                  </PushButton>
                  {isLast ? (
                    <PushButton tone="copper" onClick={onEnter} className="!px-7">
                      {t("story.enter")}
                    </PushButton>
                  ) : (
                    <PushButton tone="copper" onClick={() => go(index + 1)} className="!px-7">
                      {t("story.next")}
                    </PushButton>
                  )}
                  {canSpeak && (
                    <PushButton tone="salt" onClick={toggleSpeech} aria-pressed={speaking}>
                      {speaking ? t("story.stopListening") : t("story.listen")}
                    </PushButton>
                  )}
                  {voiceProblem && (
                    <p role="status" className="max-w-xs text-sm text-ckepi-salt/80">
                      {t("expedition.noVoice")}
                    </p>
                  )}
                </div>
              </motion.section>
            </AnimatePresence>
          </div>
        </div>
      </PaperCutBackground>
    </main>
  );
}
