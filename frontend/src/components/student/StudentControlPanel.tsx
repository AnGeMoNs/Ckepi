import { LayoutGroup } from "framer-motion";
import { useTranslation } from "react-i18next";

import { formatNumber } from "../../i18n";
import type { PlanetaryBody, PlanetarySite, TestProfileType } from "../../types/analog";
import { CardboardButton } from "../ui/CardboardButton";
import { FloatingChoice } from "../ui/FloatingChoice";
import { PaperPlanetImage } from "../ui/PaperPlanetImage";
import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";

interface StudentControlPanelProps {
  sites: PlanetarySite[];
  selectedBody: PlanetaryBody;
  selectedSiteId: string;
  customProbedSite: PlanetarySite | null;
  activeSite?: PlanetarySite;
  testProfile: TestProfileType;
  onSelectBody: (body: PlanetaryBody) => void;
  onSelectSite: (siteId: string, body?: PlanetaryBody) => void;
  onChangeTestProfile: (profile: TestProfileType) => void;
}

/** Each goal wears the cardboard piece of the condition it cares about most. */
const STUDENT_GOALS: Array<{ id: Exclude<TestProfileType, "manual_custom">; art: ParamIconName }> = [
  { id: "causal_auto", art: "relief" },
  { id: "rover_mobility", art: "slope" },
  { id: "solar_power_thermal", art: "solar" },
  { id: "isru_ice_drilling", art: "water" },
  { id: "lava_tube_habitat", art: "soil" },
  { id: "navigation_landing", art: "gravity" },
];

const WORLDS: PlanetaryBody[] = ["moon", "mars"];

/** "Marte — Cráter Jezero" reads as "Cráter Jezero" once Marte is already chosen above. */
function withoutWorldPrefix(name: string, world: string): string {
  const prefix = `${world} — `;
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

/**
 * Mission set-up for students, open on the page (no cards): the two destinations and the six
 * goals are floating cardboard pieces that light up when chosen, and the places on that world
 * are cardboard buttons.
 */
export function StudentControlPanel({
  sites,
  selectedBody,
  selectedSiteId,
  customProbedSite,
  activeSite,
  testProfile,
  onSelectBody,
  onSelectSite,
  onChangeTestProfile,
}: StudentControlPanelProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const bodySites = sites.filter((s) => s.body === selectedBody);
  const customMatchesBody = customProbedSite !== null && customProbedSite.body === selectedBody;

  const siteOptions = [
    ...(customMatchesBody && customProbedSite
      ? [
          {
            value: customProbedSite.site_id,
            label: `${t(`bodies.${customProbedSite.body}`)}: ${t(customProbedSite.name_key)} (${formatNumber(
              customProbedSite.coordinates.lat,
              lang,
              1
            )}°, ${formatNumber(customProbedSite.coordinates.lon, lang, 1)}°)`,
          },
        ]
      : []),
    ...bodySites.map((s) => ({ value: s.site_id, label: withoutWorldPrefix(t(s.name_key), t(`bodies.${s.body}`)) })),
  ];

  const pickSite = (nextId: string) => {
    const found = customProbedSite?.site_id === nextId ? customProbedSite : sites.find((s) => s.site_id === nextId);
    onSelectSite(nextId, found?.body);
  };

  const activeGoal = testProfile === "manual_custom" ? "causal_auto" : testProfile;

  return (
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:gap-14">
      {/* 1. Destination: world and place */}
      <section aria-labelledby="student-step-world" className="space-y-5">
        <h3 id="student-step-world" className="text-xl font-bold text-content sm:text-2xl">
          {t("studentControls.step1Label")}
        </h3>

        <LayoutGroup id="student-world">
          <div className="flex flex-wrap items-end gap-8 sm:gap-12" role="group" aria-label={t("studentControls.chooseWorld")}>
            {WORLDS.map((body, index) => (
              <FloatingChoice
                key={body}
                selected={selectedBody === body}
                onSelect={() => onSelectBody(body)}
                glowId="student-world-glow"
                index={index}
                artClassName="h-28 w-28 sm:h-32 sm:w-32"
                sparkleReach={84}
                art={<PaperPlanetImage planet={body} floating={false} className="h-full w-full" />}
                label={<span className="text-lg sm:text-xl">{t(`bodies.${body}`)}</span>}
              />
            ))}
          </div>
        </LayoutGroup>

        <div role="group" aria-label={t("studentControls.choosePlace")} className="flex max-w-xl flex-wrap gap-3">
          {siteOptions.map((option) => {
            const active = option.value === selectedSiteId;
            return (
              <CardboardButton
                key={option.value}
                tone={active ? "active" : "card"}
                aria-pressed={active}
                onClick={() => pickSite(option.value)}
                className="!py-2 text-left leading-snug"
              >
                {option.label}
              </CardboardButton>
            );
          })}
        </div>

        {activeSite && (
          <p className="max-w-xl text-base leading-relaxed text-content-muted">
            <strong className="text-content">{t(activeSite.name_key)}.</strong> {t(activeSite.mission_context_key)}
          </p>
        )}
      </section>

      {/* 2. What we want to test there */}
      <section aria-labelledby="student-step-goal" className="space-y-5">
        <div className="space-y-1">
          <h3 id="student-step-goal" className="text-xl font-bold text-content sm:text-2xl">
            {t("studentControls.step2Label")}
          </h3>
          <p className="text-base text-content-muted">{t("studentControls.step2Hint")}</p>
        </div>

        <LayoutGroup id="student-goal">
          <div className="grid grid-cols-2 justify-items-center gap-x-4 gap-y-8 pt-2 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-10">
            {STUDENT_GOALS.map((goal, index) => (
              <FloatingChoice
                key={goal.id}
                selected={activeGoal === goal.id}
                onSelect={() => onChangeTestProfile(goal.id)}
                glowId="student-goal-glow"
                index={index}
                artClassName="h-16 w-16 sm:h-20 sm:w-20"
                sparkleReach={56}
                art={<ParamIcon name={goal.art} className="h-full w-full drop-shadow-ckepi-logo" />}
                label={t(`studentControls.goals.${goal.id}.title`)}
              />
            ))}
          </div>
        </LayoutGroup>

        <p aria-live="polite" className="text-base leading-relaxed text-content">
          <strong>{t(`studentControls.goals.${activeGoal}.title`)}:</strong>{" "}
          <span className="text-content-muted">{t(`studentControls.goals.${activeGoal}.desc`)}</span>
        </p>
      </section>
    </div>
  );
}
