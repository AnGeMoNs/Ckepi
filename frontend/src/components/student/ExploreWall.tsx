import { useEffect, useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { STANDARD_G, WORLD_FACTS, WORLDS } from "../../data/threeWorlds";
import { LARGE_SCREEN_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { useSpeech } from "../../hooks/useSpeech";
import { formatNumber, formatPercent } from "../../i18n";
import type {
  AnalogMatchItem,
  MissionAiAnalysisResponse,
  PlanetaryBody,
  PlanetarySite,
  SiteComparisonResponse,
} from "../../types/analog";
import { FibonacciWall, type PreviewSize, type WallTile } from "../explore/FibonacciWall";
import { ContextualCuriosityStrip, useCuriosityFacts } from "../learning/ContextualCuriosityStrip";
import { AiViabilityPanel } from "../mission/AiViabilityPanel";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CardboardButton } from "../ui/CardboardButton";
import { FadeScroll } from "../ui/FadeScroll";
import { PaperPlanetImage } from "../ui/PaperPlanetImage";
import { ParamIcon } from "../ui/ParamIcon";
import { ProgressBar } from "../ui/ProgressBar";
import { PushButton } from "../ui/PushButton";
import { variableArt } from "../ui/variableArt";
import { AlikeDetail, NeverDetail, PlacesDetail, ScoreReadings, useComparisonFacts } from "./comparisonParts";

type TileId = "earth" | "planet" | "alike" | "score" | "never" | "curiosity" | "places" | "lab" | "science";

/** Slot order (0 = big block): the map first, the destination and what looks alike around it. */
const DEFAULT_ORDER: TileId[] = ["earth", "planet", "alike", "score", "never", "curiosity", "places", "lab", "science"];
/** Reading order the guide's "next" follows: where, what is alike, what never is, how much, then more. */
const TOUR: TileId[] = ["earth", "alike", "never", "score", "places", "curiosity", "planet", "lab", "science"];

interface ExploreWallProps {
  comparison: SiteComparisonResponse;
  matches: AnalogMatchItem[];
  body: PlanetaryBody;
  activeSite?: PlanetarySite;
  earthMap: ReactNode;
  planetMap: ReactNode;
  aiEnabled: boolean;
  aiAnalysis: MissionAiAnalysisResponse | null;
  onAiAnalysisChange: (next: MissionAiAnalysisResponse | null) => void;
  onSelectCell: (h3Index: string) => void;
  onOpenLearn: () => void;
  onSwitchToScientific: () => void;
  busy: boolean;
}

/** One small block: cardboard art, its name and, when there is room, its key value. */
function TilePreview({
  size,
  art,
  title,
  short,
  value,
  detail,
}: {
  size: PreviewSize;
  art: (className: string) => ReactNode;
  title: string;
  short: string;
  value?: ReactNode;
  detail?: ReactNode;
}) {
  if (size === 1) {
    return (
      <span className="flex h-full w-full flex-col items-center justify-center gap-[6cqh] p-1.5 text-center">
        {art("ckepi-wall-art ckepi-wall-art-1")}
        <span className="ckepi-wall-word-1 line-clamp-2 max-w-full font-semibold text-content">{short}</span>
      </span>
    );
  }
  if (size === 2) {
    return (
      <span className="flex h-full w-full items-center gap-3 p-3 sm:p-4">
        <span className="min-w-0 flex-1 space-y-1">
          <span className="line-clamp-2 block text-sm font-semibold leading-snug text-content">{title}</span>
          {value !== undefined && <span className="block truncate text-xl font-bold tabular-nums text-accent sm:text-2xl">{value}</span>}
        </span>
        {art("ckepi-wall-art ckepi-wall-art-2")}
      </span>
    );
  }
  return (
    <span className="flex h-full w-full flex-col gap-3 p-4 sm:p-5">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="line-clamp-2 block text-base font-bold leading-snug text-content sm:text-lg">{title}</span>
          {value !== undefined && <span className="mt-1 block truncate text-2xl font-bold tabular-nums text-accent">{value}</span>}
        </span>
        {art("ckepi-wall-art ckepi-wall-art-3")}
      </span>
      {detail !== undefined && (
        <span className="block min-h-0 flex-1 overflow-hidden text-sm leading-snug text-content-muted [mask-image:linear-gradient(to_bottom,black_75%,transparent)]">
          {detail}
        </span>
      )}
    </span>
  );
}

const img = (src: string) => (className: string) => (
  <img src={src} alt="" width={256} height={256} draggable={false} decoding="async" className={`select-none ${className}`} />
);

/**
 * Explorar Mundos for students: one board in Fibonacci proportion instead of a pile of cards.
 * The big block is what you are looking at; the guide in the corner says what it is and how to
 * read it; every other block is one tap (or one drag) away.
 */
export function ExploreWall({
  comparison,
  matches,
  body,
  activeSite,
  earthMap,
  planetMap,
  aiEnabled,
  aiAnalysis,
  onAiAnalysisChange,
  onSelectCell,
  onOpenLearn,
  onSwitchToScientific,
  busy,
}: ExploreWallProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const wide = useMediaQuery(LARGE_SCREEN_QUERY);
  const reduceMotion = Boolean(useReducedMotion());
  const [order, setOrder] = useState<TileId[]>(DEFAULT_ORDER);
  const facts = useComparisonFacts(comparison, matches);
  const curiosity = useCuriosityFacts(body, activeSite, comparison);
  const { available: canSpeak, speaking, problem: voiceProblem, speak, stop } = useSpeech();
  const match = comparison.match;
  const focus = order[0];

  // A new block in the centre (or a new comparison) means a new explanation.
  useEffect(() => stop(), [focus, match.earth_cell_h3, stop]);

  const title = (id: TileId) => t(`exploreWall.tiles.${id}`, { site: facts.planetName });
  const short = (id: TileId) => t(`exploreWall.short.${id}`);

  const tiles: WallTile<TileId>[] = [
    {
      id: "earth",
      title: title("earth"),
      fill: true,
      full: () => earthMap,
      preview: (size) => (
        <TilePreview
          size={size}
          art={img("/img/terrain-art/ckepi-map-atacama.webp")}
          title={title("earth")}
          short={short("earth")}
          value={formatPercent(match.combined_score, lang)}
          detail={facts.earthName}
        />
      ),
    },
    {
      id: "planet",
      title: title("planet"),
      fill: true,
      full: () => planetMap,
      preview: (size) => (
        <TilePreview
          size={size}
          art={img(`/img/terrain-art/ckepi-map-${body}.webp`)}
          title={title("planet")}
          short={short("planet")}
          detail={`${facts.bodyName} · ${formatNumber(comparison.site.coordinates.lat, lang, 2)}°, ${formatNumber(comparison.site.coordinates.lon, lang, 2)}°`}
        />
      ),
    },
    {
      id: "alike",
      title: title("alike"),
      full: () => <AlikeDetail comparison={comparison} facts={facts} />,
      preview: (size) => (
        <TilePreview
          size={size}
          art={(className) => <ParamIcon name="relief" className={className} />}
          title={title("alike")}
          short={short("alike")}
          value={facts.topMatches[0] ? formatPercent(facts.topMatches[0].similarity_score, lang) : undefined}
          detail={
            <span className="block space-y-1.5">
              {facts.topMatches.slice(0, 3).map((delta) => (
                <span key={delta.variable} className="flex items-center gap-2">
                  <ParamIcon name={variableArt(delta.variable)} className="h-7 w-7" />
                  <span className="min-w-0 flex-1 truncate text-content">{t(`variables.${delta.variable}.label`)}</span>
                  <span className="font-semibold tabular-nums text-status-valid">{formatPercent(delta.similarity_score, lang)}</span>
                </span>
              ))}
            </span>
          }
        />
      ),
    },
    {
      id: "score",
      title: title("score"),
      full: () => (
        <div className="space-y-10">
          <div className="flex flex-wrap gap-2">
            <Badge variant={facts.matchLevel.variant}>{facts.matchLevel.label}</Badge>
          </div>
          <ScoreReadings comparison={comparison} />
          <AiViabilityPanel
            comparison={comparison}
            readingMode="explorer"
            modelType="ridge"
            distanceMetric="euclidean"
            testProfile="causal_auto"
            penalizeEstimated={false}
            catalogContext={null}
            aiEnabled={aiEnabled}
            analysis={aiAnalysis}
            onAnalysisChange={onAiAnalysisChange}
          />
        </div>
      ),
      preview: (size) => (
        <TilePreview
          size={size}
          art={(className) => <PaperPlanetImage planet="science" floating={false} className={className} />}
          title={title("score")}
          short={`${short("score")} ${formatPercent(match.combined_score, lang)}`}
          value={formatPercent(match.combined_score, lang)}
          detail={
            <span className="block space-y-2">
              <span className="block">{t("studentPanel.terrainLabel")}</span>
              <ProgressBar value={match.s_ind} label={t("studentPanel.terrainLabel")} />
              <span className="block">{t("studentPanel.climateLabel")}</span>
              <ProgressBar value={match.s_dep} tone="warn" label={t("studentPanel.climateLabel")} />
            </span>
          }
        />
      ),
    },
    {
      id: "never",
      title: title("never"),
      full: () => <NeverDetail comparison={comparison} facts={facts} />,
      preview: (size) => (
        <TilePreview
          size={size}
          art={(className) => <ParamIcon name="gravity" className={className} />}
          title={title("never")}
          short={short("never")}
          value={facts.limits[0]?.value}
          detail={
            <span className="flex items-end justify-between gap-2">
              {facts.limits.map((limit) => (
                <span key={limit.art} className="flex min-w-0 flex-col items-center gap-1 text-center">
                  <ParamIcon name={limit.art} className="h-10 w-10" />
                  <span className="truncate font-semibold tabular-nums text-status-break">{limit.value}</span>
                </span>
              ))}
            </span>
          }
        />
      ),
    },
    {
      id: "curiosity",
      title: title("curiosity"),
      full: () => <ContextualCuriosityStrip bare body={body} activeSite={activeSite} comparison={comparison} onOpenLearn={onOpenLearn} />,
      preview: (size) => (
        <TilePreview
          size={size}
          art={(className) => <ParamIcon name={curiosity[0]?.art ?? "slope"} className={className} />}
          title={title("curiosity")}
          short={short("curiosity")}
          detail={curiosity[0]?.title}
        />
      ),
    },
    {
      id: "places",
      title: title("places"),
      full: () => <PlacesDetail comparison={comparison} facts={facts} onSelectCell={onSelectCell} />,
      preview: (size) => (
        <TilePreview
          size={size}
          art={img("/img/science-accessories/ckepi-pin-location.webp")}
          title={title("places")}
          short={short("places")}
          detail={
            <span className="block space-y-1">
              {facts.quickDiscoveries.slice(0, 3).map((item) => (
                <span key={item.earth_cell_h3} className="flex items-center justify-between gap-2">
                  <span className="truncate text-content">{item.known_analog_name ?? t(item.region_key)}</span>
                  <span className="tabular-nums">{formatPercent(item.combined_score, lang)}</span>
                </span>
              ))}
            </span>
          }
        />
      ),
    },
    {
      id: "lab",
      title: title("lab"),
      full: () => (
        // The three worlds the lab puts side by side, with the first thing you would feel: your weight.
        <div className="flex flex-col items-center gap-6 text-center 2xl:gap-8">
          <ul className="flex items-end justify-center gap-5 sm:gap-10">
            {WORLDS.map((world) => (
              <li key={world} className="flex flex-col items-center gap-1.5">
                <PaperPlanetImage planet={world} className="h-20 w-20 sm:h-24 sm:w-24 2xl:h-32 2xl:w-32" />
                <span className="text-sm font-semibold text-content sm:text-base">{t(`lab.worlds.${world}.name`)}</span>
                <span className="text-lg font-bold tabular-nums text-accent sm:text-xl">
                  {`${formatNumber(WORLD_FACTS[world].gravityMs2.value / STANDARD_G, lang, 2)} g`}
                </span>
              </li>
            ))}
          </ul>
          <p className="max-w-2xl text-lg leading-relaxed text-content sm:text-xl">{t("exploreWall.lab.body")}</p>
          <PushButton tone="copper" onClick={onOpenLearn} className="!min-h-[3.75rem] !px-8 !text-lg">
            {t("studentPanel.goToPhysicsLab")}
          </PushButton>
        </div>
      ),
      preview: (size) => (
        <TilePreview
          size={size}
          art={(className) => <PaperPlanetImage planet="steam" floating={false} className={className} />}
          title={title("lab")}
          short={short("lab")}
          detail={t("exploreWall.lab.body")}
        />
      ),
    },
    {
      id: "science",
      title: title("science"),
      full: () => (
        <div className="flex flex-col items-center gap-6 text-center 2xl:gap-8">
          <img
            src="/img/controls/ckepi-pin-hex-v1.webp"
            alt=""
            width={256}
            height={256}
            draggable={false}
            className="h-32 w-32 object-contain drop-shadow-ckepi-logo sm:h-40 sm:w-40 2xl:h-52 2xl:w-52"
          />
          <p className="max-w-2xl text-lg leading-relaxed text-content sm:text-xl">{t("exploreWall.science.body")}</p>
          <PushButton tone="ink" onClick={onSwitchToScientific} className="!min-h-[3.75rem] !px-8 !text-lg">
            {t("studentPanel.switchToScienceCta")}
          </PushButton>
        </div>
      ),
      preview: (size) => (
        <TilePreview
          size={size}
          art={img("/img/controls/ckepi-pin-hex-v1.webp")}
          title={title("science")}
          short={short("science")}
          detail={t("exploreWall.science.body")}
        />
      ),
    },
  ];

  const promote = (id: TileId) => {
    const from = order.indexOf(id);
    if (from <= 0) return;
    const next = [...order];
    [next[0], next[from]] = [next[from], next[0]];
    setOrder(next);
  };
  const nextId = TOUR[(TOUR.indexOf(focus) + 1) % TOUR.length];
  const guideText = t(`exploreWall.guide.${focus}`, { site: facts.planetName, place: facts.earthName });

  const guide = (
    <div className="ckepi-liquid flex h-full min-h-0 flex-col gap-3 rounded-[1.75rem] p-4 sm:p-5">
      {/* On phones the guide sits right under the big block, which already shows this title. */}
      <p className="hidden text-lg font-bold leading-snug text-content lg:block">{title(focus)}</p>
      <FadeScroll className="min-h-0 flex-1 pr-2">
        <p className="text-base leading-relaxed text-content-muted lg:text-sm xl:text-base">{guideText}</p>
      </FadeScroll>
      <div className="flex flex-wrap items-center gap-2">
        {canSpeak && (
          <CardboardButton
            tone={speaking ? "active" : "card"}
            aria-pressed={speaking}
            onClick={() => (speaking ? stop() : speak(`${title(focus)}. ${guideText}`))}
          >
            {speaking ? t("expedition.stopListening") : t("expedition.listen")}
          </CardboardButton>
        )}
        <Button variant="primary" onClick={() => promote(nextId)} aria-label={t("exploreWall.nextAria", { title: title(nextId) })}>
          {t("exploreWall.next")}
        </Button>
      </div>
      {voiceProblem && (
        <p role="status" className="text-sm text-content-muted">
          {t("expedition.noVoice")}
        </p>
      )}
      <p className="text-xs leading-snug text-content-muted">{t(wide ? "exploreWall.hintWide" : "exploreWall.hintNarrow")}</p>
    </div>
  );

  return (
    <FibonacciWall
      tiles={tiles}
      order={order}
      onOrderChange={setOrder}
      wide={wide}
      reduceMotion={reduceMotion}
      guide={guide}
      label={t("exploreWall.label")}
      bringLabel={(name) => t("exploreWall.bring", { title: name })}
      busy={busy}
    />
  );
}
