import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { formatNumber, formatPercent } from "../../i18n";
import type { AnalogMatchItem, SiteComparisonResponse, VariableDelta } from "../../types/analog";
import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";
import { ProgressBar } from "../ui/ProgressBar";
import { variableArt } from "../ui/variableArt";

export interface Limit {
  art: ParamIconName;
  title: string;
  value: string;
  body: string;
}

export interface ComparisonFacts {
  earthName: string;
  planetName: string;
  bodyName: string;
  isMoon: boolean;
  topMatches: VariableDelta[];
  quickDiscoveries: AnalogMatchItem[];
  limits: Limit[];
  gravityG: number;
  radiationMsv: number;
  matchLevel: { variant: "valid" | "warn" | "default"; label: string };
}

/** Everything the student wall says about one comparison, computed once. */
export function useComparisonFacts(comparison: SiteComparisonResponse, matches: AnalogMatchItem[]): ComparisonFacts {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const match = comparison.match;

  return useMemo(() => {
    const isMoon = comparison.site.body === "moon";
    const bodyName = t(`bodies.${comparison.site.body}`);
    const breakage = comparison.site.variables.breakage;
    const gravityG = breakage.gravity_g ?? (isMoon ? 0.166 : 0.38);
    const pressureMbar = breakage.atm_pressure_mbar ?? (isMoon ? 0 : 6.1);
    const radiationMsv = breakage.radiation_msv_yr ?? (isMoon ? 380 : 230);

    const topMatches = [...comparison.variable_deltas]
      .filter((d) => !d.is_breakage)
      .sort((a, b) => b.similarity_score - a.similarity_score)
      .slice(0, 4);

    const quickDiscoveries: AnalogMatchItem[] = [];
    const seen = new Set<string>();
    const bestNew = matches.find((m) => !m.is_benchmark);
    const bestKnown = matches.find((m) => m.is_benchmark);
    for (const candidate of [bestNew, bestKnown, ...matches]) {
      if (!candidate || seen.has(candidate.earth_cell_h3)) continue;
      seen.add(candidate.earth_cell_h3);
      quickDiscoveries.push(candidate);
      if (quickDiscoveries.length >= 4) break;
    }

    const limits: Limit[] = [
      {
        art: "gravity",
        title: t("studentPanel.limits.gravityTitle"),
        value: `${formatNumber(gravityG, lang, 2)} g`,
        body: t("studentPanel.limits.gravityBody", { body: bodyName, g: formatNumber(gravityG, lang, 2) }),
      },
      {
        art: "atmosphere",
        title: t("studentPanel.limits.airTitle"),
        value: pressureMbar < 0.05 ? "~0 kPa" : `${formatNumber(pressureMbar / 10, lang, 1)} kPa`,
        body: t(isMoon ? "studentPanel.limits.airMoon" : "studentPanel.limits.airMars", {
          pressure: formatNumber(pressureMbar, lang, 1),
        }),
      },
      {
        art: "radiation",
        title: t("studentPanel.limits.radiationTitle"),
        value: `~${formatNumber(radiationMsv, lang, 0)} mSv`,
        body: t("studentPanel.limits.radiationBody", { rad: formatNumber(radiationMsv, lang, 0) }),
      },
    ];

    const tier = match.engineering_recommendations.viability_tier;
    const matchLevel =
      tier === "high"
        ? { variant: "valid" as const, label: t("studentPanel.matchHigh") }
        : tier === "moderate"
          ? { variant: "warn" as const, label: t("studentPanel.matchModerate") }
          : { variant: "default" as const, label: t("studentPanel.matchPartial") };

    return {
      earthName: match.known_analog_name ?? t(match.region_key),
      planetName: t(comparison.site.name_key),
      bodyName,
      isMoon,
      topMatches,
      quickDiscoveries,
      limits,
      gravityG,
      radiationMsv,
      matchLevel,
    };
  }, [comparison, matches, match, lang, t]);
}

/** Terrain, climate and overall likeness, with the honesty line (H3 cell, uncertainty, sources). */
export function ScoreReadings({ comparison }: { comparison: SiteComparisonResponse }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const match = comparison.match;
  const readings = [
    { key: "terrain", label: t("studentPanel.terrainLabel"), hint: t("exploreWall.score.terrainHint"), value: match.s_ind, tone: match.s_ind >= 0.7 ? "valid" : "accent" },
    { key: "climate", label: t("studentPanel.climateLabel"), hint: t("exploreWall.score.climateHint"), value: match.s_dep, tone: match.s_dep >= 0.7 ? "valid" : "warn" },
    { key: "overall", label: t("studentPanel.overallLabel"), hint: t("exploreWall.score.overallHint"), value: match.combined_score, tone: match.combined_score >= 0.7 ? "valid" : "accent" },
  ] as const;
  const sources = match.provenance?.source_apis ?? [];

  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-3">
        {readings.map((reading) => (
          <div key={reading.key} className="space-y-2">
            <dt className="text-base font-semibold text-content">{reading.label}</dt>
            <dd className="space-y-2">
              <span className={`block text-4xl font-bold tabular-nums ${reading.key === "overall" ? "text-content" : "text-accent"}`}>
                {formatPercent(reading.value, lang)}
              </span>
              <ProgressBar value={reading.value} tone={reading.tone} label={reading.label} />
              <span className="block text-sm leading-relaxed text-content-muted">{reading.hint}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm leading-relaxed text-content-muted">
        {t("exploreWall.score.cell", { res: match.h3_resolution })}
        {typeof match.score_uncertainty === "number" &&
          ` · ${t("exploreWall.score.uncertainty", { value: formatPercent(match.score_uncertainty, lang) })}`}
        {sources.length > 0 && ` · ${t("exploreWall.score.sources", { sources: sources.join(", ") })}`}
      </p>
    </div>
  );
}

/** What does look alike: the closest variables, each with its cardboard piece, and the valid tests. */
export function AlikeDetail({ comparison, facts }: { comparison: SiteComparisonResponse; facts: ComparisonFacts }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const tests = comparison.match.engineering_recommendations.valid_tests;
  return (
    <div className="space-y-6">
      <p className="text-base text-content-muted">{t("studentPanel.matchesSubtitle")}</p>
      <ul className="divide-y divide-border-subtle/60">
        {facts.topMatches.map((delta) => (
          <li key={delta.variable} className="flex items-center gap-4 py-3">
            <ParamIcon name={variableArt(delta.variable)} className="h-14 w-14 drop-shadow-ckepi-logo" />
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-content">{t(`variables.${delta.variable}.label`)}</p>
              <p className="text-sm tabular-nums text-content-muted">
                {facts.planetName} <strong className="text-content">{formatNumber(delta.planetary_value, lang, 1)}</strong>
                {" · "}
                {t("studentPanel.earthShort")} <strong className="text-content">{formatNumber(delta.earth_value, lang, 1)}</strong>
              </p>
            </div>
            <span className="text-xl font-bold tabular-nums text-status-valid">{formatPercent(delta.similarity_score, lang)}</span>
          </li>
        ))}
      </ul>
      {tests.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-lg font-semibold text-content">{t("studentPanel.experimentsCanTestTitle")}</h4>
          <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-content marker:text-status-valid">
            {tests.map((testKey) => (
              <li key={testKey}>{t(testKey)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** What can never look alike: gravity, air and radiation as large cardboard pieces, no cards. */
export function NeverDetail({ comparison, facts }: { comparison: SiteComparisonResponse; facts: ComparisonFacts }) {
  const { t } = useTranslation();
  const tests = comparison.match.engineering_recommendations.invalid_tests;
  return (
    <div className="space-y-8">
      <p className="text-base text-content-muted">{t("studentPanel.differencesSubtitle")}</p>
      <ul className="grid grid-cols-1 gap-8 sm:grid-cols-3">
        {facts.limits.map((limit) => (
          <li key={limit.art} className="flex flex-row items-start gap-4 sm:flex-col sm:items-center sm:text-center">
            <ParamIcon name={limit.art} className="h-20 w-20 drop-shadow-ckepi-logo sm:h-24 sm:w-24" />
            <div className="min-w-0 space-y-1">
              <p className="text-lg font-bold text-content">{limit.title}</p>
              <p className="text-2xl font-bold tabular-nums text-status-break">{limit.value}</p>
              <p className="text-sm leading-relaxed text-content-muted">{limit.body}</p>
            </div>
          </li>
        ))}
      </ul>
      {tests.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-lg font-semibold text-content">{t("studentPanel.experimentsCannotTestTitle")}</h4>
          <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-content marker:text-status-break">
            {tests.map((testKey) => (
              <li key={testKey}>{t(testKey)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Other highlighted places on Earth: one tap compares that place instead. */
export function PlacesDetail({
  comparison,
  facts,
  onSelectCell,
}: {
  comparison: SiteComparisonResponse;
  facts: ComparisonFacts;
  onSelectCell: (h3Index: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <div className="space-y-5">
      <p className="text-base text-content-muted sm:text-lg">{t("exploreWall.places.body")}</p>
      <ol className="space-y-3">
        {facts.quickDiscoveries.map((item, index) => {
          const active = item.earth_cell_h3 === comparison.match.earth_cell_h3;
          return (
            <li key={item.earth_cell_h3}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelectCell(item.earth_cell_h3)}
                className={`${active ? "ckepi-cardboard ckepi-cardboard-active" : "ckepi-cardboard"} flex min-h-14 w-full items-center gap-4 rounded-[1.25rem] px-4 py-2.5 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:px-5`}
              >
                <span className="w-6 shrink-0 text-center text-2xl font-bold tabular-nums opacity-60">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold sm:text-lg">{item.known_analog_name ?? t(item.region_key)}</span>
                  <span className="block text-sm tabular-nums opacity-75">
                    {t("exploreWall.places.where", {
                      lat: formatNumber(item.coordinates.lat, lang, 2),
                      lon: formatNumber(item.coordinates.lon, lang, 2),
                      res: item.h3_resolution,
                    })}
                  </span>
                </span>
                <span className="shrink-0 text-xl font-bold tabular-nums sm:text-2xl">{formatPercent(item.combined_score, lang)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
