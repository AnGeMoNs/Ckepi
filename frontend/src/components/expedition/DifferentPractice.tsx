import { useState } from "react";

import { CardboardButton } from "../ui/CardboardButton";
import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";
import { useNumberFormat } from "./format";
import { useLevelText } from "./levelText";
import { PracticeShell } from "./PracticeShell";
import { MOON_SITE, type ExpeditionData, type Level } from "./types";

type World = "mars" | "moon";

const BACKPACK_KG = 10;
/** Standard gravity in m/s² (CGPM 1901), to show g in SI units for the Técnico level. */
const STANDARD_GRAVITY = 9.80665;

interface DifferentPracticeProps {
  data: ExpeditionData;
  level: Level;
}

interface GapCard {
  key: "gravity" | "pressure" | "radiation" | "thermal";
  art: ParamIconName;
  value: string;
  why: string;
  /** Técnico only: where the number comes from (constant, regional reference or model). */
  note: string | null;
}

/** What is NOT similar: the irreducible physical gap, plus a terrain counter-example. */
export function DifferentPractice({ data, level }: DifferentPracticeProps) {
  const fmt = useNumberFormat();
  const lt = useLevelText(level);
  const [world, setWorld] = useState<World>("mars");
  const say = (key: string, params?: Record<string, string>) => lt.text(`expedition.steps.different.${key}`, `different.${key}`, params);

  const mars = data.candidate.site.variables;
  const moon = data.sites.find((s) => s.site_id === MOON_SITE)?.variables ?? null;
  const earth = data.candidate.match.earth_variables;
  const target = world === "mars" ? mars : moon;

  // No hard-coded constants: if the Moon site has not loaded yet, the card shows only its sourced label.
  const gravity = target?.breakage.gravity_g;
  const radiation = target?.breakage.radiation_msv_yr;
  const dtWorld = target?.dependent.diurnal_temp_amplitude_k;
  const dtEarth = earth.dependent.diurnal_temp_amplitude_k;
  const earthMsv = earth.breakage.radiation_msv_yr;
  // Ratio of two catalogue values, rounded: an order of magnitude, not a dose for a person.
  const radiationRatio = radiation !== undefined && earthMsv > 0 ? fmt(radiation / earthMsv, 0) : null;

  const cards: GapCard[] = [
    {
      key: "gravity",
      art: "gravity",
      value: say(`gravity.${world}`),
      why: gravity === undefined ? "" : say("gravity.why", { kg: fmt(BACKPACK_KG * gravity, 1) }),
      note: gravity === undefined ? null : lt.extra("different.gravity.note", { ms2: fmt(gravity * STANDARD_GRAVITY) }),
    },
    {
      key: "pressure",
      art: "atmosphere",
      value: say(`pressure.${world}`),
      // Earth cell pressure in mbar → kPa.
      why: say("pressure.why", { kpa: fmt(earth.breakage.atm_pressure_mbar / 10, 0) }),
      note:
        target === null
          ? null
          : lt.extra(`different.pressure.note.${world}`, {
              mbar: fmt(target.breakage.atm_pressure_mbar, 2),
              kpa: fmt(target.breakage.atm_pressure_mbar / 10, 2),
              earthMbar: fmt(earth.breakage.atm_pressure_mbar, 0),
            }),
    },
    {
      key: "radiation",
      art: "radiation",
      value: say(`radiation.${world}`),
      // Simple explains radiation as "times more than on Earth", so it needs the ratio.
      why: level === "kid" && radiationRatio === null ? "" : say("radiation.why", { msv: fmt(earthMsv, 1), x: radiationRatio ?? "" }),
      note:
        radiation === undefined || radiationRatio === null
          ? null
          : lt.extra("different.radiation.note", { world: fmt(radiation, 0), earth: fmt(earthMsv, 1), x: radiationRatio }),
    },
  ];
  if (dtWorld !== undefined && dtEarth !== undefined) {
    // A temperature difference is the same number in K and in °C.
    cards.push({
      key: "thermal",
      art: "temperature",
      // Jezero's ΔT is transferred from Curiosity's REMS series at Gale (a regional reference, not a
      // local measurement); the Moon's comes from a radiative model in the catalogue.
      value: say(world === "moon" ? "thermal.valueModel" : "thermal.value", { dt: fmt(dtWorld, 0) }),
      why: say("thermal.why", { dt: fmt(dtEarth, 0) }),
      note: lt.extra(`different.thermal.note.${world}`, { dt: fmt(dtWorld, 1) }),
    });
  }

  const negative = data.negativeTerrain?.scale_sensitivity.find((p) => p.resolution_m === 30) ?? null;

  return (
    <PracticeShell id="different" level={level}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={say("worldLabel")}>
          {(["mars", "moon"] as const).map((key) => (
            <CardboardButton key={key} tone={world === key ? "active" : "card"} aria-pressed={world === key} onClick={() => setWorld(key)}>
              {say(key)}
            </CardboardButton>
          ))}
        </div>

        {/* The irreducible gap as large cardboard pieces in relief, without cards. */}
        <ul className="grid grid-cols-1 gap-x-8 gap-y-8 py-2 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => (
            <li key={card.key} className="flex flex-row items-start gap-4 sm:flex-col sm:items-center sm:text-center">
              <ParamIcon name={card.art} className="h-20 w-20 drop-shadow-ckepi-logo sm:h-28 sm:w-28" />
              <div className="min-w-0 space-y-1">
                <p className="text-base font-semibold">{say(`${card.key}.label`)}</p>
                <p className="text-xl font-bold leading-snug text-status-break">{card.value}</p>
                {card.why && <p className="text-base leading-relaxed text-content-muted">{card.why}</p>}
                {card.note && <p className="text-sm leading-relaxed tabular-nums text-content-muted">{card.note}</p>}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-base font-semibold">{say("lab")}</p>

        {negative && (
          <div className="border-l-4 border-status-break py-1 pl-4">
            <p className="text-lg font-bold">{say("terrainTitle")}</p>
            <p className="mt-1 text-base">
              {say("terrain", {
                median: fmt(negative.earth_slope_median_deg, level === "kid" ? 0 : 2),
                jezero: fmt(negative.planetary_slope_median_deg, level === "kid" ? 0 : 2),
                w1: fmt(negative.slope_wasserstein_deg),
                lo: fmt(negative.slope_w1_ci_low),
                hi: fmt(negative.slope_w1_ci_high),
                ks: fmt(negative.slope_ks_stat),
              })}
            </p>
          </div>
        )}
      </div>
    </PracticeShell>
  );
}
