import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";

import { STANDARD_G, WORLD_FACTS, WORLDS, type SourceId, type WorldId } from "../../data/threeWorlds";
import type { PlanetarySite } from "../../types/analog";
import { useNumberFormat } from "../expedition/format";
import { useFigureAvailable } from "../ui/AnatomyFigure";
import { CardboardButton } from "../ui/CardboardButton";
import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";
import { PaperPlanetImage } from "../ui/PaperPlanetImage";
import { PushButton } from "../ui/PushButton";
import { DayBench } from "./bench/DayBench";
import { FigureLab } from "./FigureLab";
import { FIGURES } from "./figureParts";
import {
  AirMetaphor,
  DayMetaphor,
  GravityMetaphor,
  RadiationMetaphor,
  SwingMetaphor,
  type MetaphorProps,
} from "./Metaphors";
import { useLocalWorlds } from "./useLocalWorlds";

type ParamId = "gravity" | "air" | "radiation" | "swing" | "day";

const ICON: Record<ParamId, ParamIconName> = {
  gravity: "gravity",
  air: "atmosphere",
  radiation: "radiation",
  swing: "temperature",
  day: "solar",
};

/** Each parameter: its flat version (when its figure or 3D bench cannot load), sources and possible answers. */
const PARAMS: { id: ParamId; Metaphor: ComponentType<MetaphorProps>; sources: SourceId[]; choices: WorldId[] }[] = [
  { id: "gravity", Metaphor: GravityMetaphor, sources: ["nssdca"], choices: WORLDS },
  { id: "air", Metaphor: AirMetaphor, sources: ["nssdca", "snapshot"], choices: WORLDS },
  { id: "radiation", Metaphor: RadiationMetaphor, sources: ["unscear", "hassler2014", "reitz2012"], choices: ["moon", "mars"] },
  { id: "swing", Metaphor: SwingMetaphor, sources: ["snapshot"], choices: WORLDS },
  { id: "day", Metaphor: DayMetaphor, sources: ["nssdca"], choices: WORLDS },
];

interface WorldLabProps {
  sites?: PlanetarySite[];
  onStartMission: () => void;
}

const EMPTY_SITES: PlanetarySite[] = [];

/**
 * Learn workshop: three cardboard worlds on the table. Tapping one opens its card; each value
 * is then crossed with the other two worlds through a predict → observe → explain experiment.
 */
export function WorldLab({ sites = EMPTY_SITES, onStartMission }: WorldLabProps) {
  const { t } = useTranslation();
  const fmt = useNumberFormat();
  const reduceMotion = Boolean(useReducedMotion());
  const local = useLocalWorlds(sites);
  const [world, setWorld] = useState<WorldId>("mars");
  const [param, setParam] = useState<ParamId>("gravity");
  const [prediction, setPrediction] = useState<WorldId | null>(null);
  const [run, setRun] = useState(0);

  const current = PARAMS.find((p) => p.id === param) ?? PARAMS[0];
  // Gravity, air, radiation and the day–night swing run on their isometric figures; the length of
  // the day on the 3D bench.
  const figureAvailable = useFigureAvailable(param === "day" ? FIGURES.gravity.name : FIGURES[param].name);
  const answer = t(`lab.params.${param}.answer`) as WorldId;
  const revealed = prediction !== null;

  const chooseParam = (next: ParamId) => {
    setParam(next);
    setPrediction(null);
  };
  const predict = (choice: WorldId) => {
    setPrediction(choice);
    setRun((n) => n + 1);
  };

  const again = <CardboardButton onClick={() => setPrediction(null)}>{t("lab.predict.again")}</CardboardButton>;

  // The world card: one line per parameter, in a readable default unit.
  const facts = WORLD_FACTS[world];
  const swing = local.swing[world];
  const card: { id: ParamId; value: string }[] = [
    { id: "gravity", value: `${fmt(facts.gravityMs2.value / STANDARD_G, 2)} g` },
    {
      id: "air",
      value: world === "moon" ? `≈ 0 ${t("lab.units.kpa")}` : `${fmt(facts.pressureMbar.value / 10, facts.pressureMbar.value < 100 ? 2 : 0)} ${t("lab.units.kpa")}`,
    },
    { id: "radiation", value: `${fmt(facts.radiationMsvYr.value, facts.radiationMsvYr.value < 10 ? 1 : 0)} ${t("lab.units.msvYr")}` },
    { id: "swing", value: swing ? `${fmt(swing.k, 0)} ${t("lab.units.c")}` : "" },
    { id: "day", value: `${fmt(facts.solarDayH.value, facts.solarDayH.value < 100 ? 1 : 0)} ${t("lab.units.h")}` },
  ];

  return (
    <section className="flex flex-col gap-6" aria-labelledby="lab-title">
      <header className="flex flex-col gap-2">
        <h1 id="lab-title" className="text-3xl font-bold leading-tight sm:text-5xl">
          {t("lab.title")}
        </h1>
        <p className="max-w-3xl text-lg leading-relaxed text-content-muted sm:text-xl">{t("lab.lead")}</p>
      </header>

      {/* The table: three cardboard worlds. The chosen one comes forward. */}
      <LayoutGroup>
        <ul className="ckepi-paper-table grid grid-cols-3 items-end gap-2 rounded-3xl px-2 pb-4 pt-6 sm:gap-6 sm:px-6">
          {WORLDS.map((id) => {
            const active = id === world;
            return (
              <li key={id} className="flex justify-center">
                <motion.button
                  type="button"
                  onClick={() => setWorld(id)}
                  aria-pressed={active}
                  aria-label={`${t(`lab.worlds.${id}.name`)}: ${t(`lab.worlds.${id}.place`)}`}
                  className="group flex flex-col items-center gap-2 rounded-3xl p-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent"
                  animate={{ scale: active ? 1 : 0.8, opacity: active ? 1 : 0.85 }}
                  whileHover={reduceMotion ? undefined : { scale: active ? 1.04 : 0.86 }}
                  whileTap={reduceMotion ? undefined : { scale: active ? 0.97 : 0.78 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                >
                  <PaperPlanetImage planet={id} className="h-24 w-24 sm:h-40 sm:w-40 lg:h-48 lg:w-48" floating={active} />
                  <span className={`rounded-full px-3 py-1 text-sm font-bold sm:text-lg ${active ? "ckepi-cardboard ckepi-cardboard-active" : "ckepi-cardboard"}`}>
                    {t(`lab.worlds.${id}.name`)}
                  </span>
                  {active && (
                    <motion.span layoutId="lab-place" className="text-xs font-semibold text-content-muted sm:text-sm">
                      {t(`lab.worlds.${id}.place`)}
                    </motion.span>
                  )}
                </motion.button>
              </li>
            );
          })}
        </ul>
      </LayoutGroup>

      {/* The world's card: tap a value to cross it with the other worlds. */}
      <AnimatePresence mode="wait">
        <motion.div
          key={world}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, rotate: -0.6 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <h2 className="mb-4 text-xl font-bold sm:text-2xl">{t("lab.factsTitle", { world: t(`lab.worlds.${world}.name`) })}</h2>
          {/* Only the cardboard icons: no boxes. The open one lifts and is underlined in copper. */}
          <ul className="grid grid-cols-6 gap-y-6 sm:grid-cols-5">
            {card.map((item, index) => {
              const active = item.id === param;
              return (
                <li key={item.id} className={`col-span-2 flex justify-center sm:col-span-1 ${index === 3 ? "col-start-2 sm:col-start-auto" : ""}`}>
                  <button
                    type="button"
                    onClick={() => chooseParam(item.id)}
                    aria-pressed={active}
                    aria-label={`${t("lab.openParam", { param: t(`lab.params.${item.id}.tab`) })}: ${item.value}`}
                    className="group flex min-h-11 w-full flex-col items-center gap-1 rounded-3xl px-1 pb-1 text-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent"
                  >
                    <motion.span
                      className={`block transition-[filter,opacity] duration-300 ${active ? "" : "opacity-80 saturate-[.8] group-hover:opacity-100 group-hover:saturate-100"}`}
                      animate={reduceMotion ? undefined : { y: active ? -8 : 0, scale: active ? 1.1 : 1 }}
                      whileHover={reduceMotion || active ? undefined : { y: -4 }}
                      transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    >
                      <ParamIcon name={ICON[item.id]} className="h-16 w-16 drop-shadow-ckepi-logo sm:h-20 sm:w-20 lg:h-24 lg:w-24" />
                    </motion.span>
                    <span className={`text-sm font-semibold leading-tight sm:text-base ${active ? "text-accent" : "text-content"}`}>
                      {t(`lab.params.${item.id}.tab`)}
                    </span>
                    <span className="text-lg font-bold tabular-nums leading-tight text-content sm:text-xl">{item.value}</span>
                    <span className="flex h-1 w-12 justify-center" aria-hidden="true">
                      {active && <motion.span layoutId="lab-param-mark" className="h-1 w-full rounded-full bg-accent" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </motion.div>
      </AnimatePresence>

      {/* Predict → observe → explain. No box: the question and its answers on one line, then the
          figure (or the 3D bench) where the three worlds run the same experiment. */}
      <section aria-labelledby="lab-param-title" className="flex flex-col gap-6">
        <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-10">
          <div className="min-w-0">
            <h2 id="lab-param-title" className="text-2xl font-bold leading-tight sm:text-3xl">
              {t(`lab.params.${param}.tab`)}
            </h2>
            <p className="mt-2 text-lg leading-relaxed text-content-muted sm:text-xl">{t(`lab.params.${param}.question`)}</p>
          </div>
          <div
            role="group"
            aria-label={t(`lab.params.${param}.question`)}
            className={`grid gap-3 ${current.choices.length === 2 ? "grid-cols-2" : "grid-cols-3"} lg:flex`}
          >
            {current.choices.map((choice) => (
              <PushButton
                key={choice}
                tone={prediction === choice ? "copper" : "salt"}
                aria-pressed={prediction === choice}
                onClick={() => predict(choice)}
                className="w-full lg:w-36"
              >
                {t(`lab.worlds.${choice}.name`)}
              </PushButton>
            ))}
          </div>
        </div>

        <AnimatePresence>
          {revealed && (
            <motion.div
              key={`${param}-result`}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-5"
            >
              <p aria-live="polite" className={`text-xl font-bold ${prediction === answer ? "text-status-valid" : "text-status-warn"}`}>
                {prediction === answer ? t("lab.predict.right") : t("lab.predict.wrong")}
              </p>
              {param === "day" ? (
                <DayBench
                  selected={world}
                  run={run}
                  onRun={() => setRun((n) => n + 1)}
                  fallback={<current.Metaphor run={run} selected={world} local={local} />}
                >
                  {again}
                </DayBench>
              ) : figureAvailable ? (
                <FigureLab key={param} param={param} world={world} onWorld={setWorld} local={local} run={run} onRun={() => setRun((n) => n + 1)}>
                  {again}
                </FigureLab>
              ) : figureAvailable === false ? (
                <>
                  <current.Metaphor run={run} selected={world} local={local} />
                  <div className="flex flex-wrap items-center gap-3">
                    <PushButton tone="copper" onClick={() => setRun((n) => n + 1)} className="!min-h-12 !px-6">
                      {t(`lab.params.${param}.action`)}
                    </PushButton>
                    {again}
                  </div>
                </>
              ) : (
                <div className="min-h-[34rem] rounded-3xl bg-ckepi-space/60" aria-hidden="true" />
              )}
              <p className="ckepi-paper-strip pt-5 text-lg leading-relaxed">{t(`lab.params.${param}.why`)}</p>
              <p className="text-sm text-content-muted">
                {t("lab.sources.label")}: {current.sources.map((src) => t(`lab.sources.${src}`)).join("; ")}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Bridge to the solution: from the three worlds to finding an analog in Antofagasta. */}
      <div className="ckepi-paper-card-salt flex flex-col items-start gap-3 rounded-3xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <p className="text-lg font-bold sm:text-xl">{t("lab.missionCta")}</p>
        <CardboardButton tone="primary" size="lg" onClick={onStartMission} className="shrink-0 font-bold">
          {t("lab.missionButton")}
        </CardboardButton>
      </div>
    </section>
  );
}
