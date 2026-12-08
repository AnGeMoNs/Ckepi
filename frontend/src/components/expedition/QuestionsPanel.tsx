import { useTranslation } from "react-i18next";

import { CardboardButton } from "../ui/CardboardButton";
import { useNumberFormat } from "./format";
import { useLevelText } from "./levelText";
import { TerrainSource } from "./TerrainSource";
import type { ExpeditionData, Level } from "./types";

interface QuestionsPanelProps {
  data: ExpeditionData;
  level: Level;
  onOpenScience: () => void;
  onRestart: () => void;
}

/**
 * Close of the Investigate stage: the pitch's three questions, answered with the real numbers and
 * their limits — in the words of the chosen reading level.
 */
export function QuestionsPanel({ data, level, onOpenScience, onRestart }: QuestionsPanelProps) {
  const { t } = useTranslation();
  const fmt = useNumberFormat();
  const lt = useLevelText(level);
  const terrain = data.candidateTerrain;
  const slope = terrain.slope_distribution;
  const at = (m: number) => terrain.scale_sensitivity.find((p) => p.resolution_m === m);
  const mars = data.candidate.site.variables;
  const params = {
    w1: fmt(slope.wasserstein_distance),
    yungay: fmt(slope.control_yungay_w1),
    lo: fmt(slope.w1_ci_95[0]),
    hi: fmt(slope.w1_ci_95[1]),
    ks: fmt(slope.ks_statistic),
    yks: fmt(slope.control_yungay_ks),
    res: fmt(terrain.common_resolution_m, 0),
    km: fmt(terrain.window_size_km, 0),
    w60: fmt(at(60)?.slope_wasserstein_deg ?? Number.NaN),
    w90: fmt(at(90)?.slope_wasserstein_deg ?? Number.NaN),
    g: fmt(mars.breakage.gravity_g, 2),
    dt: fmt(mars.dependent.diurnal_temp_amplitude_k, 0),
  };

  return (
    <article className="flex flex-col gap-5" aria-labelledby="expedition-questions">
      <header>
        <p className="text-lg font-semibold text-accent">{t("expedition.done.title")}</p>
        <h2 id="expedition-questions" className="text-2xl font-bold leading-tight sm:text-3xl">
          {t("expedition.questions.title")}
        </h2>
      </header>
      <ol className="grid gap-3 md:grid-cols-3">
        {(["q1", "q2", "q3"] as const).map((q, i) => (
          <li key={q} className="ckepi-paper-card-salt flex flex-col gap-2 rounded-2xl p-5">
            <span aria-hidden="true" className="ckepi-cardboard inline-flex h-9 w-9 items-center justify-center rounded-full font-bold tabular-nums">
              {i + 1}
            </span>
            <p className="text-lg font-bold">{lt.text(`expedition.questions.${q}.q`, `questions.${q}.q`)}</p>
            <p className="text-base leading-relaxed">{lt.text(`expedition.questions.${q}.a`, `questions.${q}.a`, params)}</p>
          </li>
        ))}
      </ol>
      <p className="text-lg">{t("expedition.done.text")}</p>
      <p className="text-base font-semibold text-accent">{t("expedition.preselection")}</p>
      <details className="text-sm text-content-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent underline-offset-4 hover:underline">
          {t("expedition.sourceLabel")}
        </summary>
        <div className="mt-1 space-y-1">
          <TerrainSource terrain={data.candidateTerrain} />
        </div>
      </details>
      <div className="flex flex-wrap gap-3">
        <CardboardButton tone="primary" size="lg" onClick={onOpenScience} className="font-bold">
          {t("expedition.done.science")}
        </CardboardButton>
        <CardboardButton size="lg" onClick={onRestart}>
          {t("expedition.done.restart")}
        </CardboardButton>
      </div>
    </article>
  );
}
