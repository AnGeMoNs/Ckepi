import { useState } from "react";

import { CardboardButton } from "../ui/CardboardButton";
import { useNumberFormat } from "./format";
import { useLevelText } from "./levelText";
import { PracticeShell } from "./PracticeShell";
import { TerrainSource } from "./TerrainSource";
import type { ExpeditionData, Level } from "./types";

const MAX_DEG = 20;

interface MeasurePracticeProps {
  data: ExpeditionData;
  level: Level;
}

/** Measure: tilt a cardboard plank to feel what a slope in degrees means, then snap to the real medians. */
export function MeasurePractice({ data, level }: MeasurePracticeProps) {
  const fmt = useNumberFormat();
  const lt = useLevelText(level);
  const say = (key: string, params?: Record<string, string>) => lt.text(`expedition.steps.measure.${key}`, `measure.${key}`, params);
  const sensitivity = data.candidateTerrain.scale_sensitivity;
  const point = sensitivity.find((p) => p.resolution_m === 30) ?? sensitivity[0];
  const jezero = point.planetary_slope_median_deg;
  const pampa = point.earth_slope_median_deg;
  const [deg, setDeg] = useState(jezero);
  // Rise in centimetres for every metre walked: tan(angle) × 100, which is also the grade in %.
  const riseCm = Math.tan((deg * Math.PI) / 180) * 100;
  // Simple rounds to whole degrees and centimetres; the snapshot values stay the same underneath.
  const digits = level === "kid" ? 0 : 1;
  const scaleTitle = lt.extra("measure.scaleTitle");

  return (
    <PracticeShell
      id="measure"
      level={level}
      params={{ jezero: fmt(jezero), pampa: fmt(pampa) }}
      source={<TerrainSource terrain={data.candidateTerrain} />}
    >
      <div className="ckepi-paper-card grid gap-5 rounded-2xl p-4 md:grid-cols-[1.2fr_1fr] md:items-center sm:p-6">
        <svg viewBox="0 0 300 140" className="h-40 w-full" aria-hidden="true">
          {/* Ground line and the plank pivoting on its left end */}
          <path d="M10 120 H290" className="stroke-content/40" strokeWidth="3" strokeLinecap="round" />
          <g transform={`rotate(${-deg} 30 120)`}>
            <rect x="30" y="108" width="250" height="12" rx="3" className="fill-ckepi-copper" />
            <rect x="30" y="108" width="250" height="4" rx="2" className="fill-ckepi-salt" opacity="0.5" />
            <circle cx="250" cy="100" r="8" className="fill-ckepi-sulfur" />
          </g>
          <circle cx="30" cy="120" r="6" className="fill-content" />
        </svg>
        <div className="flex flex-col gap-3">
          <label htmlFor="expedition-slope" className="text-lg font-semibold tabular-nums">
            {say("angle", { deg: fmt(deg, digits) })}
          </label>
          <input
            id="expedition-slope"
            type="range"
            min={0}
            max={MAX_DEG}
            step={0.1}
            value={deg}
            onChange={(event) => setDeg(Number(event.target.value))}
            className="h-11 w-full accent-accent"
          />
          <p className="text-base tabular-nums text-content-muted">{say("rise", { cm: fmt(riseCm, digits) })}</p>
          <div className="flex flex-wrap gap-2">
            <CardboardButton tone={deg === jezero ? "active" : "card"} aria-pressed={deg === jezero} onClick={() => setDeg(jezero)}>
              {say("snapJezero", { deg: fmt(jezero) })}
            </CardboardButton>
            <CardboardButton tone={deg === pampa ? "active" : "card"} aria-pressed={deg === pampa} onClick={() => setDeg(pampa)}>
              {say("snapPampa", { deg: fmt(pampa) })}
            </CardboardButton>
          </div>
          <p className="text-sm text-content-muted">{say("medianNote", { res: fmt(point.resolution_m, 0) })}</p>
        </div>
      </div>

      {/* Técnico: the same medians at 30, 60 and 90 m — does the conclusion survive coarser pixels? */}
      {scaleTitle && (
        <div className="mt-5 space-y-2">
          <p className="text-base font-semibold">{scaleTitle}</p>
          <ul className="space-y-1 text-base tabular-nums text-content-muted">
            {sensitivity.map((p) => (
              <li key={p.resolution_m}>
                {lt.extra("measure.scaleRow", {
                  res: fmt(p.resolution_m, 0),
                  jezero: fmt(p.planetary_slope_median_deg),
                  pampa: fmt(p.earth_slope_median_deg),
                  jezeroP90: fmt(p.planetary_slope_p90_deg),
                  pampaP90: fmt(p.earth_slope_p90_deg),
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PracticeShell>
  );
}
