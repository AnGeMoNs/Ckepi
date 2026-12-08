import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { formatNumber } from "../../i18n";
import type { PlanetaryBody, PlanetarySite, SiteComparisonResponse } from "../../types/analog";
import { computeRoverSlopeComparison, computeWeightComparison } from "../../utils/planetaryPhysics";
import { Button } from "../ui/Button";
import { Card, CardContent } from "../ui/Card";
import { CardboardButton } from "../ui/CardboardButton";
import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";


export interface CuriosityFact {
  art: ParamIconName;
  title: string;
  body: string;
}

/** The "did you know?" facts for the chosen world and comparison (also used by the wall preview). */
export function useCuriosityFacts(
  body: PlanetaryBody,
  activeSite?: PlanetarySite,
  comparison?: SiteComparisonResponse | null
): CuriosityFact[] {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return useMemo(() => {
    const siteLabel = activeSite ? t(activeSite.name_key) : t(`bodies.${body}`);
    const deltas = comparison?.variable_deltas ?? [];
    const slopeDelta = deltas.find((d) => d.variable === "slope_deg");
    const thermalDelta = deltas.find((d) => d.variable === "diurnal_temp_amplitude_k");
    const roughDelta = deltas.find((d) => d.variable === "topographic_roughness");

    const slope = slopeDelta?.earth_value ?? activeSite?.variables.independent.slope_deg ?? 15;
    const rover = computeRoverSlopeComparison(100, slope, 0.55);
    const targetNormal = body === "moon" ? rover.moon.normalForceN : rover.mars.normalForceN;
    const weight80 = computeWeightComparison(80);

    const list: CuriosityFact[] = [
      {
        art: "slope",
        title: t("curiosity.title"),
        body: t("curiosity.body", {
          body: t(`bodies.${body}`),
          slope: formatNumber(slope, lang, 1),
          targetNormal: formatNumber(targetNormal, lang, 0),
          earthNormal: formatNumber(rover.earth.normalForceN, lang, 0),
        }),
      },
      {
        art: "gravity",
        title: t("curiosity.gravityTitle"),
        body: t("curiosity.gravityBody", {
          body: t(`bodies.${body}`),
          marsN: formatNumber(weight80.mars.weightN, lang, 1),
          moonN: formatNumber(weight80.moon.weightN, lang, 1),
        }),
      },
    ];

    if (thermalDelta) {
      list.push({
        art: "temperature",
        title: t("curiosity.thermalTitle"),
        body: t("curiosity.thermalBody", {
          site: siteLabel,
          planetVal: formatNumber(thermalDelta.planetary_value, lang, 1),
          earthVal: formatNumber(thermalDelta.earth_value, lang, 1),
        }),
      });
    }

    if (roughDelta) {
      list.push({
        art: "relief",
        title: t("curiosity.roughnessTitle"),
        body: t("curiosity.roughnessBody", {
          site: siteLabel,
          planetVal: formatNumber(roughDelta.planetary_value, lang, 2),
          earthVal: formatNumber(roughDelta.earth_value, lang, 2),
        }),
      });
    }

    return list;
  }, [activeSite, body, comparison, lang, t]);
}

interface ContextualCuriosityStripProps {
  body: PlanetaryBody;
  activeSite?: PlanetarySite;
  comparison?: SiteComparisonResponse | null;
  onOpenLearn: () => void;
  /** Inside a block of the Explorar wall: no own card. */
  bare?: boolean;
}

export const ContextualCuriosityStrip = memo(function ContextualCuriosityStrip({
  body,
  activeSite,
  comparison,
  onOpenLearn,
  bare = false,
}: ContextualCuriosityStripProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [factIdx, setFactIdx] = useState(0);

  const facts = useCuriosityFacts(body, activeSite, comparison);

  const currentFact = facts[factIdx % facts.length];

  // Quick mini-challenge (mass vs weight) grounded in the selected body
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState<string | null>(null);
  const roverMassKg = 100;
  const roverWeights = computeWeightComparison(roverMassKg);
  const bodyWeight = roverWeights[body];
  const gravityPct = Math.round((bodyWeight.gravityMs2 / roverWeights.earth.gravityMs2) * 100);
  const quizOptions = [
    { id: "a", label: t("quickQuiz.optA") },
    { id: "b", label: t("quickQuiz.optB") },
    { id: "c", label: t("quickQuiz.optC") },
  ];

  const content = (
    <>
        <div className={`flex flex-col gap-4 sm:flex-row sm:items-center ${bare ? "sm:gap-8" : "sm:gap-6"}`} aria-live="polite">
          <ParamIcon
            name={currentFact.art}
            className={`shrink-0 drop-shadow-ckepi-logo ${bare ? "h-28 w-28 sm:h-36 sm:w-36 2xl:h-44 2xl:w-44" : "h-20 w-20 sm:h-24 sm:w-24"}`}
          />
          <div className="min-w-0 flex-1 space-y-3">
            <p className={`font-bold leading-snug text-content text-balance ${bare ? "text-xl sm:text-2xl 2xl:text-3xl" : "text-lg sm:text-xl"}`}>{currentFact.title}</p>
            <p className={`max-w-3xl leading-relaxed text-content-muted ${bare ? "text-base sm:text-lg" : "text-base"}`}>{currentFact.body}</p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {facts.length > 1 && (
            <CardboardButton onClick={() => setFactIdx((prev) => (prev + 1) % facts.length)}>
              {t("curiosity.nextFact")}
            </CardboardButton>
          )}
          <CardboardButton
            tone={quizOpen ? "active" : "card"}
            aria-expanded={quizOpen}
            aria-controls="quick-quiz"
            onClick={() => setQuizOpen((prev) => !prev)}
          >
            {t("quickQuiz.cta")}
          </CardboardButton>
          <Button variant="primary" onClick={onOpenLearn} className="sm:ml-auto">
            {t("curiosity.cta")}
          </Button>
        </div>

        {quizOpen && (
          <fieldset id="quick-quiz" className="space-y-4 border-t border-border-subtle/60 pt-5">
            <legend className="float-left mb-4 w-full text-lg font-semibold text-content">
              {t("quickQuiz.question", { body: t(`bodies.${body}`) })}
            </legend>
            <div className="clear-both flex flex-col gap-3 lg:flex-row lg:flex-wrap">
              {quizOptions.map((opt) => {
                const selected = quizAnswer === opt.id;
                return (
                  <CardboardButton
                    key={opt.id}
                    tone={selected ? "active" : "card"}
                    aria-pressed={selected}
                    onClick={() => setQuizAnswer(opt.id)}
                    className="h-auto justify-start py-2 text-left leading-snug"
                  >
                    {opt.label}
                  </CardboardButton>
                );
              })}
            </div>
            <div aria-live="polite">
              {quizAnswer && (
                <p className="max-w-3xl text-base leading-relaxed text-content">
                  <strong className={quizAnswer === "b" ? "text-status-valid" : "text-status-warn"}>
                    {quizAnswer === "b" ? t("learn.correctLabel") : t("quickQuiz.tryAgain")}
                  </strong>{" "}
                  {quizAnswer === "b" &&
                    t("quickQuiz.explanation", {
                      body: t(`bodies.${body}`),
                      pct: gravityPct,
                      mass: roverMassKg,
                      earthN: formatNumber(roverWeights.earth.weightN, lang, 0),
                      bodyN: formatNumber(bodyWeight.weightN, lang, 0),
                    })}
                </p>
              )}
            </div>
          </fieldset>
        )}
    </>
  );

  if (bare) return <div className="space-y-8">{content}</div>;
  return (
    <Card>
      <CardContent className="space-y-6">{content}</CardContent>
    </Card>
  );
});
