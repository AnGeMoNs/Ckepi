import { useState } from "react";
import { useTranslation } from "react-i18next";

import { AnatomyFigure } from "../ui/AnatomyFigure";
import { CardboardButton } from "../ui/CardboardButton";
import { useNumberFormat } from "./format";
import { useLevelText } from "./levelText";
import { PracticeShell } from "./PracticeShell";
import { TerrainSource } from "./TerrainSource";
import type { ExpeditionData, Level } from "./types";

type Earth = "pampa" | "yungay";

const W = 320;
const H = 120;

interface ComparePracticeProps {
  data: ExpeditionData;
  level: Level;
}

/** Compare: two "piles" of slopes (real histograms); W₁ says how many degrees separate them. */
export function ComparePractice({ data, level }: ComparePracticeProps) {
  const { t } = useTranslation();
  const fmt = useNumberFormat();
  const lt = useLevelText(level);
  const say = (key: string, params?: Record<string, string>) => lt.text(`expedition.steps.compare.${key}`, `compare.${key}`, params);
  const [earth, setEarth] = useState<Earth>("pampa");
  const terrain = data.candidateTerrain;
  const slope = terrain.slope_distribution;
  const earthDensity = earth === "pampa" ? slope.earth_density : slope.control_yungay_density;
  const maxDensity = Math.max(...slope.planetary_density, ...slope.earth_density, ...slope.control_yungay_density, 1e-9);
  const n = slope.bin_centers.length;
  const slot = W / n;
  const bar = slot * 0.4;
  const [lo, hi] = slope.w1_ci_95;
  // Simple keeps one decimal; the interval is still shown, in words.
  const digits = level === "kid" ? 1 : 2;

  const params = {
    w1: fmt(slope.wasserstein_distance, digits),
    lo: fmt(lo, digits),
    hi: fmt(hi, digits),
    yungay: fmt(slope.control_yungay_w1, digits),
  };

  // Técnico only: the second distance, how the interval was built, and whether it holds at 60–90 m.
  const at = (m: number) => terrain.scale_sensitivity.find((p) => p.resolution_m === m);
  const coarse = [at(60), at(90)];
  const technical = [
    lt.extra("compare.ks", {
      ks: fmt(slope.ks_statistic),
      kslo: fmt(slope.ks_ci_95[0]),
      kshi: fmt(slope.ks_ci_95[1]),
      yks: fmt(slope.control_yungay_ks),
    }),
    lt.extra("compare.method", {
      iters: fmt(terrain.bootstrap_iterations, 0),
      px: fmt(terrain.block_bootstrap_size_px, 0),
      blockM: fmt(terrain.block_bootstrap_size_px * terrain.common_resolution_m, 0),
      km: fmt(terrain.window_size_km, 0),
      res: fmt(terrain.common_resolution_m, 0),
    }),
    coarse[0] && coarse[1]
      ? lt.extra("compare.sensitivity", { w1: params.w1, w60: fmt(coarse[0].slope_wasserstein_deg), w90: fmt(coarse[1].slope_wasserstein_deg) })
      : null,
  ].filter((line): line is string => line !== null);

  return (
    <PracticeShell id="compare" level={level} params={params} source={<TerrainSource terrain={data.candidateTerrain} />}>
      <div className="ckepi-paper-card rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap gap-2" role="group" aria-label={say("legendEarth")}>
          {(["pampa", "yungay"] as const).map((key) => (
            <CardboardButton key={key} tone={earth === key ? "active" : "card"} aria-pressed={earth === key} onClick={() => setEarth(key)}>
              {say(key)}
            </CardboardButton>
          ))}
        </div>

        <svg viewBox={`0 0 ${W} ${H + 4}`} className="mt-4 h-44 w-full" aria-hidden="true">
          {slope.bin_centers.map((_, i) => {
            const mh = (slope.planetary_density[i] / maxDensity) * H;
            const eh = (earthDensity[i] / maxDensity) * H;
            const x = i * slot + slot * 0.1;
            return (
              <g key={i}>
                <rect x={x} y={H - mh} width={bar} height={mh} rx="1.5" className="fill-planet-mars" />
                <rect x={x + bar} y={H - eh} width={bar} height={eh} rx="1.5" className="fill-ckepi-sulfur" />
              </g>
            );
          })}
          <path d={`M0 ${H + 1} H${W}`} className="stroke-content/40" strokeWidth="2" />
        </svg>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-content-muted">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-planet-mars" />
            {say("legendJezero")}
            <span aria-hidden="true" className="ml-3 inline-block h-3 w-3 rounded-sm bg-ckepi-sulfur" />
            {say(earth)}
          </span>
          <span>{say("axis")}</span>
        </div>

        <p className="mt-4 text-xl font-semibold tabular-nums" aria-live="polite">
          {earth === "pampa" ? say("result", params) : say("resultNoCi", { w1: params.yungay })}
        </p>
        <p className="text-base text-content-muted">{say("closer")}</p>
        {technical.length > 0 && (
          <ul className="mt-3 space-y-1 text-base tabular-nums text-content-muted">
            {technical.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-lg font-semibold text-accent">{say("winner")}</p>
      </div>
      <div className="mt-6">
        <AnatomyFigure name="slope-machine" title={t("science.machine.title")} />
      </div>
    </PracticeShell>
  );
}
