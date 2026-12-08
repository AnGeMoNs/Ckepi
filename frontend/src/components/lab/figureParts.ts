import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { STANDARD_G, WORLD_FACTS, type SourceId, type WorldId } from "../../data/threeWorlds";
import { useNumberFormat } from "../expedition/format";
import type { FigureName } from "../ui/AnatomyFigure";
import type { LocalWorlds } from "./useLocalWorlds";

export type FigureParam = "gravity" | "air" | "radiation" | "swing";

/** One explained part of a figure and where the figure draws it. */
export interface FigurePart {
  id: string;
  /** CSS selector of the part inside the figure page; `column` is the world's column (0 Earth, 1 Moon, 2 Mars). */
  anchor: (column: number) => string;
}

export interface FigureSetup {
  name: FigureName;
  /** The figure's own button that runs this experiment. */
  action: string;
  parts: FigurePart[];
}

/**
 * Which Anatomy figure explains each parameter, the button that runs it and its three explained
 * parts. The selectors are the `data-part`/`data-shield` hooks the builds in
 * public/figures/_build already write for their own animation.
 */
export const FIGURES: Record<FigureParam, FigureSetup> = {
  gravity: {
    name: "gravity-bench",
    action: "[data-jump]",
    parts: [
      { id: "scale", anchor: (column) => `[data-part="needle${column}"]` },
      { id: "launch", anchor: (column) => `[data-part="plunger${column}"]` },
      { id: "jump", anchor: (column) => `[data-part="flag${column}"]` },
    ],
  },
  air: {
    name: "pressure-chamber",
    action: "[data-pump]",
    parts: [
      { id: "gauge", anchor: () => '[data-part="needle"]' },
      { id: "balloon", anchor: () => '[data-part="balloon"]' },
      { id: "pump", anchor: () => '[data-part="handle"]' },
    ],
  },
  radiation: {
    name: "weather-station",
    action: '[data-run="year"]',
    parts: [
      { id: "dosimeter", anchor: () => '[data-part="counter"]' },
      { id: "shields", anchor: () => '[data-shield="earth"]' },
      { id: "tokens", anchor: () => '[data-part="tokens"]' },
    ],
  },
  swing: {
    name: "weather-station",
    action: '[data-run="day"]',
    parts: [
      { id: "thermometer", anchor: () => '[data-part="column"]' },
      { id: "blanket", anchor: () => '[data-shield="earth"]' },
      { id: "clock", anchor: () => '[data-part="hand"]' },
    ],
  },
};

export interface PartInfo {
  title: string;
  /** The selected world's number for this part. */
  value: string;
  lines: string[];
  sources: SourceId[];
}

// The same bench as the figures (public/figures/_build): a 10 kg backpack, a 50 cm jump on Earth,
// one token per 2.4 mSv (UNSCEAR world average) and the air column over the detector, g/cm²
// (Earth at sea level; Gale crater on Mars, Hassler et al. 2014).
const BACKPACK_KG = 10;
const EARTH_JUMP_M = 0.5;
const TOKEN_MSV = 2.4;
const COLUMN: Record<WorldId, number> = { earth: 1033, mars: 20, moon: 0 };

const unique = (ids: SourceId[]): SourceId[] => Array.from(new Set(ids));

/** Text and numbers for one explained part, for the world the figure shows. */
export function usePartInfo(local: LocalWorlds) {
  const { t } = useTranslation();
  const fmt = useNumberFormat();

  return useCallback(
    (param: FigureParam, part: string, w: WorldId): PartInfo => {
      const key = `lab.figure.${param}.${part}`;
      const title = t(`${key}.title`);
      const where = t(`lab.figure.in.${w}`);
      const kpa = (mbar: number) =>
        mbar < 0.01 ? t("lab.figure.air.gauge.vacuum") : `${fmt(mbar / 10, mbar < 100 ? 2 : 0)} ${t("lab.units.kpa")}`;
      const column = (world: WorldId) =>
        COLUMN[world] === 0 ? t("lab.figure.radiation.shields.none") : t("lab.figure.radiation.shields.value", { col: fmt(COLUMN[world], 0) });

      switch (param) {
        case "gravity": {
          const g = WORLD_FACTS[w].gravityMs2.value;
          const gEarth = WORLD_FACTS.earth.gravityMs2.value;
          const v0 = Math.sqrt(2 * gEarth * EARTH_JUMP_M);
          const lower = gEarth / g;
          if (part === "scale") {
            return {
              title,
              value: t(`${key}.value`, { kg: fmt((BACKPACK_KG * g) / gEarth, 1) }),
              lines: [
                t(`${key}.text`, { where, g: `${fmt(g / STANDARD_G, 2)} g (${fmt(g, 2)} ${t("lab.units.ms2")})` }),
                t(`${key}.extra`),
              ],
              sources: [WORLD_FACTS[w].gravityMs2.source],
            };
          }
          if (part === "launch") {
            return { title, value: t(`${key}.value`, { v: fmt(v0, 2) }), lines: [t(`${key}.text`)], sources: [WORLD_FACTS[w].gravityMs2.source] };
          }
          return {
            title,
            value: t(`${key}.value`, { cm: fmt(100 * EARTH_JUMP_M * lower, 0), s: fmt((2 * v0) / g, 1) }),
            lines: [t(`${key}.text`), w === "earth" ? t(`${key}.earth`) : t(`${key}.other`, { where, x: fmt(lower, 1) })],
            sources: [WORLD_FACTS[w].gravityMs2.source],
          };
        }

        case "air": {
          const mbar = WORLD_FACTS[w].pressureMbar.value;
          const pampa = local.pampaPressureMbar;
          if (part === "gauge") {
            const lines = [t(`${key}.${w}`)];
            if (w === "earth" && pampa !== null) lines.push(t("lab.params.air.pampa", { v: kpa(pampa) }));
            if (w !== "earth") lines.push(t(`${key}.armstrong`));
            return {
              title,
              value: kpa(mbar),
              lines,
              sources: w === "earth" && pampa !== null ? ["nssdca", "snapshot"] : [WORLD_FACTS[w].pressureMbar.source],
            };
          }
          if (part === "balloon") {
            const grow = WORLD_FACTS.earth.pressureMbar.value / mbar;
            return {
              title,
              value: w === "mars" ? t(`${key}.mars`, { x: fmt(grow, 0) }) : t(`${key}.${w}`),
              lines: [t(`${key}.text`), t(`${key}.burst`)],
              sources: [WORLD_FACTS[w].pressureMbar.source],
            };
          }
          return {
            title,
            value: w === "earth" ? t(`${key}.earth`) : t(`${key}.value`, { v: kpa(mbar) }),
            lines: [t(`${key}.text`)],
            sources: [WORLD_FACTS[w].pressureMbar.source],
          };
        }

        case "radiation": {
          const dose = WORLD_FACTS[w].radiationMsvYr.value;
          const doseText = fmt(dose, dose < 10 ? 1 : 0);
          if (part === "dosimeter") {
            return {
              title,
              value: t(`${key}.value`, { dose: doseText }),
              lines: [t(`${key}.${w}`, { dose: `${doseText} mSv`, x: fmt(dose / WORLD_FACTS.earth.radiationMsvYr.value, 0) })],
              sources: [WORLD_FACTS[w].radiationMsvYr.source],
            };
          }
          if (part === "shields") {
            return { title, value: column(w), lines: [t(`${key}.text`), t(`${key}.${w}`)], sources: ["nssdca", "hassler2014"] };
          }
          const tokens = dose / TOKEN_MSV;
          const count = Math.abs(tokens - Math.round(tokens)) < 0.05 ? fmt(Math.round(tokens), 0) : `≈ ${fmt(Math.round(tokens), 0)}`;
          return {
            title,
            value: t(`${key}.value`, { n: count }),
            lines: [t(`${key}.text`)],
            sources: unique(["unscear", WORLD_FACTS[w].radiationMsvYr.source]),
          };
        }

        case "swing": {
          if (part === "thermometer") {
            const swing = local.swing[w];
            if (!swing) return { title, value: "…", lines: [t(`${key}.text`)], sources: ["snapshot"] };
            return {
              title,
              value: t(`${key}.value`, { v: `${fmt(swing.k, 0)} ${t("lab.units.c")}` }),
              lines: [
                t(`${key}.text`),
                t(`${key}.where`, {
                  place: t(`lab.worlds.${w}.place`),
                  kind: swing.measured ? t("lab.params.swing.measured") : t("lab.params.swing.model"),
                }),
              ],
              sources: ["snapshot"],
            };
          }
          if (part === "blanket") {
            return { title, value: column(w), lines: [t(`${key}.${w}`)], sources: ["nssdca", "hassler2014"] };
          }
          return { title, value: t(`${key}.${w}`), lines: [t(`${key}.text`)], sources: [WORLD_FACTS[w].solarDayH.source] };
        }
      }
    },
    [t, fmt, local]
  );
}
