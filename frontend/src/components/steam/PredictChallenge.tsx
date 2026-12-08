import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { formatNumber } from "../../i18n";
import { useLevelText } from "../expedition/levelText";
import type { ExpeditionData, Level, PracticeId } from "../expedition/types";

/** Points for a right prediction. */
export const PREDICT_POINTS = 10;

interface Prediction {
  question: string;
  options: { id: string; label: string }[];
  answer: string;
  explanation: string;
}

/** Mars gravity in g (CLAUDE.md, rule 1); the catalogue value is preferred when present. */
const MARS_G_FALLBACK = 0.38;
/** Standard gravity in m/s² (CGPM 1901), to turn g into newtons for the Técnico level. */
const STANDARD_GRAVITY = 9.80665;
const BACKPACK_KG = 10;

/**
 * One "predict before you look" question per practice, answered from the same real snapshot
 * the practice uses — never a made-up number. The reading level changes the wording, never the data.
 */
export function usePrediction(id: PracticeId, data: ExpeditionData, level: Level): Prediction | null {
  const { i18n } = useTranslation();
  const lt = useLevelText(level);
  const fmt = (v: number, d = 2) => formatNumber(v, i18n.language, d);
  const terrain = data.candidateTerrain;
  const base = `steam.predict.${id}`;
  const own = `predict.${id}`;
  const say = (key: string, params?: Record<string, string>) => lt.text(`${base}.${key}`, `${own}.${key}`, params);
  // Simple reads degrees with one decimal; the comparison (and the right answer) uses the full values.
  const d = level === "kid" ? 1 : 2;
  if (id === "observe") {
    const range = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
    const pampa = range(terrain.earth_profile_elev_m);
    const jezero = range(terrain.planetary_profile_elev_m);
    return {
      question: say("q"),
      options: [
        { id: "pampa", label: say("pampa") },
        { id: "jezero", label: say("jezero") },
      ],
      answer: pampa >= jezero ? "pampa" : "jezero",
      explanation: say("explain", { pampa: fmt(pampa, 0), jezero: fmt(jezero, 0), res: fmt(terrain.common_resolution_m, 0) }),
    };
  }
  if (id === "measure") {
    const scale = terrain.scale_sensitivity.find((p) => p.resolution_m === 30) ?? terrain.scale_sensitivity[0];
    if (!scale) return null;
    return {
      question: say("q"),
      options: [
        { id: "pampa", label: say("pampa") },
        { id: "jezero", label: say("jezero") },
      ],
      answer: scale.earth_slope_median_deg > scale.planetary_slope_median_deg ? "pampa" : "jezero",
      explanation: say("explain", {
        pampa: fmt(scale.earth_slope_median_deg, d),
        jezero: fmt(scale.planetary_slope_median_deg, d),
        pampaP90: fmt(scale.earth_slope_p90_deg),
        jezeroP90: fmt(scale.planetary_slope_p90_deg),
      }),
    };
  }
  if (id === "compare") {
    const slope = terrain.slope_distribution;
    return {
      question: say("q"),
      options: [
        { id: "pampa", label: say("pampa") },
        { id: "yungay", label: say("yungay") },
      ],
      answer: slope.wasserstein_distance <= slope.control_yungay_w1 ? "pampa" : "yungay",
      explanation: say("explain", {
        pampa: fmt(slope.wasserstein_distance, d),
        yungay: fmt(slope.control_yungay_w1, d),
        lo: fmt(slope.w1_ci_95[0]),
        hi: fmt(slope.w1_ci_95[1]),
        ks: fmt(slope.ks_statistic),
        yks: fmt(slope.control_yungay_ks),
      }),
    };
  }
  if (id === "different") {
    const g = data.sites.find((s) => s.site_id === "mars_jezero_crater")?.variables.breakage.gravity_g ?? MARS_G_FALLBACK;
    const felt = BACKPACK_KG * g;
    return {
      question: say("q", { g: fmt(g) }),
      options: [
        { id: "low", label: say("low", { v: fmt(felt, 0) }) },
        { id: "same", label: say("same") },
        { id: "high", label: say("high", { v: fmt(BACKPACK_KG / g, 0) }) },
      ],
      answer: "low",
      explanation: say("explain", {
        g: fmt(g),
        v: fmt(felt, 1),
        gms2: fmt(g * STANDARD_GRAVITY),
        n: fmt(BACKPACK_KG * g * STANDARD_GRAVITY, 0),
        ne: fmt(BACKPACK_KG * STANDARD_GRAVITY, 0),
      }),
    };
  }
  return null;
}

interface PredictChallengeProps {
  id: PracticeId;
  prediction: Prediction;
  choice: string | undefined;
  onChoose: (optionId: string, right: boolean) => void;
  children: ReactNode;
}

/**
 * Predict → observe → explain: the learner bets first, then the practice (the evidence) opens.
 * A wrong bet is welcomed — it is how science learns.
 */
export function PredictChallenge({ id, prediction, choice, onChoose, children }: PredictChallengeProps) {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());
  const answered = choice !== undefined;
  const right = answered && choice === prediction.answer;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={`predict-${id}`} className={`ckepi-liquid rounded-3xl p-5 sm:p-6 ${answered ? "" : "ckepi-liquid-glow"}`}>
        <h3 id={`predict-${id}`} className="text-xl font-bold leading-snug sm:text-2xl">{prediction.question}</h3>
        {!answered && <p className="mt-1 text-base text-content-muted">{t("steam.predict.hint")}</p>}

        <div role="group" aria-labelledby={`predict-${id}`} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {prediction.options.map((option) => {
            const picked = choice === option.id;
            const isAnswer = option.id === prediction.answer;
            const tone = !answered ? "salt" : isAnswer ? "copper" : picked ? "ink" : "salt";
            return (
              <motion.button
                key={option.id}
                type="button"
                disabled={answered}
                aria-pressed={picked}
                onClick={() => onChoose(option.id, option.id === prediction.answer)}
                whileTap={reduceMotion || answered ? undefined : { scale: 0.97 }}
                className={`ckepi-push ckepi-push-${tone} min-h-16 w-full text-lg disabled:cursor-default disabled:opacity-100 ${answered && !isAnswer && !picked ? "opacity-50" : ""}`}
              >
                {option.label}
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence>
          {answered && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 space-y-1"
              aria-live="polite"
            >
              {choice !== "skip" && (
                <p className={`text-lg font-bold ${right ? "text-status-valid" : "text-status-warn"}`}>
                  {right ? t("steam.predict.right", { n: PREDICT_POINTS }) : t("steam.predict.wrong")}
                </p>
              )}
              <p className="text-base leading-relaxed text-content">{prediction.explanation}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {!answered && (
          <button
            type="button"
            onClick={() => onChoose("skip", false)}
            className="mt-4 min-h-11 text-sm font-semibold text-content-muted underline-offset-4 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t("steam.predict.skip")}
          </button>
        )}
      </section>

      <AnimatePresence>
        {answered && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 160, damping: 22 }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
