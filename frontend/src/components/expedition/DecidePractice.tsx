import { useTranslation } from "react-i18next";

import { CardboardButton } from "../ui/CardboardButton";
import { useNumberFormat } from "./format";
import { useLevelText } from "./levelText";
import { PracticeShell } from "./PracticeShell";
import type { ExpeditionData, Level } from "./types";

/** Standard gravity in m/s² (CGPM 1901). */
const STANDARD_GRAVITY = 9.80665;

interface TestCard {
  /** i18n key of the test name. */
  labelKey: string;
  /** Reason key under expedition.steps.decide.reasons. */
  reason: string;
  /** What the evidence says: can it be rehearsed outdoors in the pampa? */
  canTest: boolean;
}

/** Engine keys look like "tests.valid.baseline_instrument_calibration"; the reason id is the last part. */
function reasonOf(testKey: string) {
  return testKey.split(".").pop() ?? "fallback";
}

interface DecidePracticeProps {
  data: ExpeditionData;
  level: Level;
  /** Report the learner's first answer; the mission retains it across stations. */
  onAnswer?: (card: number, value: boolean) => void;
  answers: Readonly<Record<number, boolean>>;
}

/** Decide: yes/no cards built from the engine's own protocol for the candidate cell. */
export function DecidePractice({ data, level, answers, onAnswer }: DecidePracticeProps) {
  const { t, i18n } = useTranslation();
  const fmt = useNumberFormat();
  const lt = useLevelText(level);
  const base = "expedition.steps.decide";
  const say = (key: string, params?: Record<string, string>) => lt.text(`${base}.${key}`, `decide.${key}`, params);
  const recs = data.candidate.match.engineering_recommendations;

  const cards: TestCard[] = [
    { labelKey: `${base}.routes`, reason: "routes", canTest: true },
    ...recs.valid_tests.map((key) => ({ labelKey: key, reason: reasonOf(key), canTest: true })),
    ...recs.invalid_tests.map((key) => ({ labelKey: key, reason: reasonOf(key), canTest: false })),
  ];

  // The catalogue numbers behind each reason; only the Técnico wording quotes them.
  const slope = data.candidateTerrain.slope_distribution;
  const mars = data.candidate.site.variables.breakage;
  const earth = data.candidate.match.earth_variables.breakage;
  const reasonParams = {
    w1: fmt(slope.wasserstein_distance),
    lo: fmt(slope.w1_ci_95[0]),
    hi: fmt(slope.w1_ci_95[1]),
    earthMbar: fmt(earth.atm_pressure_mbar, 0),
    marsMbar: fmt(mars.atm_pressure_mbar, 2),
    pressureRatio: fmt(earth.atm_pressure_mbar / mars.atm_pressure_mbar, 0),
    g: fmt(mars.gravity_g, 3),
    ms2: fmt(mars.gravity_g * STANDARD_GRAVITY),
    earthMsv: fmt(earth.radiation_msv_yr, 1),
    marsMsv: fmt(mars.radiation_msv_yr, 0),
  };

  const reasonText = (reason: string) => {
    const known = i18n.exists(`${base}.reasons.${reason}`) ? reason : "fallback";
    return say(`reasons.${known}`, reasonParams);
  };

  return (
    <PracticeShell id="decide" level={level} source={<p>{t(`${base}.source`)}</p>}>
      <p className="mb-3 text-lg font-semibold">{say("ask")}</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {cards.map((card, i) => {
          const answer = answers[i];
          const answered = answer !== undefined;
          const right = answered && answer === card.canTest;
          return (
            <li key={card.labelKey} className={`ckepi-liquid flex flex-col gap-3 rounded-3xl p-5 ${answered && right ? "ckepi-liquid-glow" : ""}`}>
              <p className="text-base font-semibold">{lt.text(card.labelKey, `decide.cards.${card.reason}`)}</p>
              <div className="flex gap-2" role="group" aria-label={say("ask")}>
                {([true, false] as const).map((value) => (
                  <CardboardButton
                    key={String(value)}
                    tone={answer === value ? "active" : "card"}
                    aria-pressed={answer === value}
                    onClick={() => {
                      if (answers[i] === undefined) onAnswer?.(i, value);
                    }}
                    className="min-w-16 font-bold"
                  >
                    {value ? t(`${base}.yes`) : t(`${base}.no`)}
                  </CardboardButton>
                ))}
              </div>
              {answered && (
                <div aria-live="polite" className={`text-base ${right ? "text-status-valid" : "text-status-warn"}`}>
                  <p className="font-bold">
                    {right ? t(`${base}.right`) : t(`${base}.wrong`)} {card.canTest ? say("verdictYes") : say("verdictNo")}
                  </p>
                  <p>{reasonText(card.reason)}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </PracticeShell>
  );
}
