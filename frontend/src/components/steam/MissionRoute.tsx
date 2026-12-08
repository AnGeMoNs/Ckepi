import { animate, motion, useMotionValue, useReducedMotion, useTransform, type AnimationPlaybackControls } from "framer-motion";
import { Check } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { AiSeal } from "../ui/AiSeal";
import { FloatingArt } from "../ui/FloatingChoice";
import { StationArt } from "./StationArt";

export interface RouteStation {
  id: string;
  label: string;
}

interface MissionRouteProps {
  stations: RouteStation[];
  current: number;
  earned: ReadonlySet<string>;
  onGo: (index: number) => void;
}

interface Point {
  x: number;
  y: number;
}

/** One stretch of the route, from a station to the next, as a cubic Bézier curve. */
interface Stretch {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
}

/** A station's place on screen: the centre of its icon and the radius the line keeps clear. */
interface Stop extends Point {
  r: number;
}

/** Decorative AI illustration (public/img/backgrounds/README.md): a cut-paper night sky over the Moon. */
const SKY = "/img/backgrounds/ckepi-el-limite-honesto-desktop.webp";

/* The stations ride a gentle wave (level, down, level, up…), so the line reads as a flight path.
   With six stations the last one sits low, clear of the Earth in the sky of the picture. */
const WAVE = ["", "translate-y-3 sm:translate-y-5", "", "-translate-y-3 sm:-translate-y-5"] as const;

const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** A smooth curve through every station (Catmull-Rom, written as Bézier stretches). */
function stretchesThrough(points: Point[]): Stretch[] {
  return points.slice(0, -1).map((from, i) => {
    const to = points[i + 1];
    const before = points[i - 1] ?? from;
    const after = points[i + 2] ?? to;
    return {
      from,
      c1: { x: from.x + (to.x - before.x) / 6, y: from.y + (to.y - before.y) / 6 },
      c2: { x: to.x - (after.x - from.x) / 6, y: to.y - (after.y - from.y) / 6 },
      to,
    };
  });
}

/** The first share `t` of a stretch, as a stretch of its own (de Casteljau). */
function cut({ from, c1, c2, to }: Stretch, t: number): Stretch {
  const a = lerp(from, c1, t);
  const b = lerp(c1, c2, t);
  const c = lerp(c2, to, t);
  const d = lerp(a, b, t);
  return { from, c1: a, c2: d, to: lerp(d, lerp(b, c, t), t) };
}

const curveTo = ({ c1, c2, to }: Stretch) => `C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${to.x} ${to.y}`;

/** SVG path from the first station to `at`, counted in stations (fractional while travelling). */
function routeTo(stretches: Stretch[], at: number): string {
  if (stretches.length === 0) return "";
  const end = Math.max(0, Math.min(stretches.length, at));
  const whole = Math.floor(end);
  const parts = [`M ${stretches[0].from.x} ${stretches[0].from.y}`, ...stretches.slice(0, whole).map(curveTo)];
  if (end - whole > 0.001) parts.push(curveTo(cut(stretches[whole], end - whole)));
  return parts.join(" ");
}

/** The point of the route `at` stations from the first. */
function pointAt(stretches: Stretch[], at: number): Point {
  if (stretches.length === 0) return { x: 0, y: 0 };
  const end = Math.max(0, Math.min(stretches.length, at));
  const whole = Math.min(Math.floor(end), stretches.length - 1);
  return cut(stretches[whole], end - whole).to;
}

/**
 * The mission route: the cardboard icon of each station floats in a night sky over the Moon,
 * with no card around it, and a dotted line joins them in order. The line turns copper up to the
 * current station; moving to another one sends a spark of light along it while the pool of
 * light under the icons glides to the new station. Tapping an icon travels to that station.
 */
export function MissionRoute({ stations, current, earned, onGo }: MissionRouteProps) {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());
  const uid = useId().replace(/:/g, "");
  const maskId = `ckepi-route-mask-${uid}`;
  const fadeId = `ckepi-route-fade-${uid}`;
  const frame = useRef<HTMLElement>(null);
  const arts = useRef<(HTMLSpanElement | null)[]>([]);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [stops, setStops] = useState<Stop[]>([]);
  const [stretches, setStretches] = useState<Stretch[]>([]);

  // Where the light of the route is, counted in stations; fractional while it travels.
  const pos = useMotionValue(current);
  const trip = useRef<AnimationPlaybackControls | null>(null);
  const litPath = useTransform(pos, (p) => routeTo(stretches, p));
  const sparkX = useTransform(pos, (p) => pointAt(stretches, p).x);
  const sparkY = useTransform(pos, (p) => pointAt(stretches, p).y);

  useEffect(() => {
    trip.current?.stop();
    if (reduceMotion) {
      pos.set(current);
      return;
    }
    const distance = Math.abs(current - pos.get());
    trip.current = animate(pos, current, { duration: Math.min(1.1, 0.45 + 0.1 * distance), ease: [0.45, 0, 0.2, 1] });
  }, [current, pos, reduceMotion]);

  const measure = useCallback(() => {
    const node = frame.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    const found = arts.current.slice(0, stations.length).map((art): Stop => {
      if (!art) return { x: 0, y: 0, r: 0 };
      const rect = art.getBoundingClientRect();
      return {
        x: rect.left - box.left - node.clientLeft + rect.width / 2,
        y: rect.top - box.top - node.clientTop + rect.height / 2,
        r: rect.width / 2,
      };
    });
    setSize({ width: Math.max(1, node.clientWidth), height: Math.max(1, node.clientHeight) });
    setStops(found);
    setStretches(stretchesThrough(found));
  }, [stations.length]);

  useLayoutEffect(() => measure(), [measure]);

  useEffect(() => {
    const node = frame.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  // Arrow keys move between the stations; Enter or Space travels.
  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-station]"));
    const at = buttons.findIndex((button) => button === document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, at + step))]?.focus();
  };

  return (
    <nav ref={frame} aria-label={t("steam.route.label")} className="ckepi-route-sky dark px-2 pb-4 pt-5 sm:px-6 sm:pb-5 sm:pt-7">
      <img src={SKY} alt="" aria-hidden="true" width={2560} height={1440} loading="lazy" decoding="async" draggable={false} className="ckepi-route-art" />
      <AiSeal className="absolute right-3 top-3 z-10" />

      {/* The line: dots for the whole trip, copper for the stretch travelled, and a spark at its
          head. A mask keeps it clear of the icons, fading it out as it reaches each one, so it only
          runs between them. */}
      <svg aria-hidden="true" viewBox={`0 0 ${size.width} ${size.height}`} className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id={fadeId}>
            <stop offset="0.6" className="ckepi-route-mask-hide" />
            <stop offset="1" className="ckepi-route-mask-show" />
          </radialGradient>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
            <rect width={size.width} height={size.height} className="fill-white" />
            {stops.map((stop, i) => (
              <circle key={stations[i]?.id ?? i} cx={stop.x} cy={stop.y} r={stop.r * 1.35} fill={`url(#${fadeId})`} />
            ))}
          </mask>
        </defs>
        <g mask={`url(#${maskId})`}>
          <path d={routeTo(stretches, stretches.length)} className="ckepi-route-line" />
          <motion.path d={litPath} className="ckepi-route-lit" />
          <motion.circle cx={sparkX} cy={sparkY} r={4.5} className="ckepi-route-spark" />
        </g>
      </svg>

      <ol onKeyDown={onKeyDown} className="relative flex py-3 sm:py-5">
        {stations.map((station, index) => {
          const isCurrent = index === current;
          const done = earned.has(station.id);
          return (
            <li key={station.id} className={`flex min-w-0 flex-1 basis-0 justify-center ${WAVE[index % WAVE.length]}`}>
              <button
                type="button"
                data-station=""
                onClick={() => onGo(index)}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={done ? `${station.label} · ${t("steam.route.done")}` : undefined}
                className="group flex min-h-11 min-w-11 flex-col items-center gap-2 rounded-3xl p-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  ref={(node) => {
                    arts.current[index] = node;
                  }}
                  className="relative block"
                >
                  {/* A small lift on hover; the measured box above stays still. */}
                  <span className="block transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
                    <FloatingArt
                      selected={isCurrent}
                      glowId="mission-route-glow"
                      index={index}
                      sparkleReach={44}
                      artClassName="h-11 w-11 sm:h-14 sm:w-14 lg:h-20 lg:w-20"
                    >
                      <StationArt id={station.id} className="h-full w-full drop-shadow-md" />
                    </FloatingArt>
                  </span>
                  {done && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute -right-1 -top-1 z-20 grid h-5 w-5 place-items-center rounded-full bg-ckepi-copper text-ckepi-space ring-2 ring-ckepi-space/70 sm:h-6 sm:w-6"
                      initial={reduceMotion ? false : { scale: 0, rotate: -30 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 420, damping: 16 }}
                    >
                      <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={3} />
                    </motion.span>
                  )}
                </span>
                {/* On a phone only the icons show (their names stay for screen readers). */}
                <span
                  className={`ckepi-legible sr-only text-xs font-bold leading-tight transition-colors sm:not-sr-only sm:max-w-[9rem] lg:text-sm ${
                    isCurrent ? "text-content" : "text-content/85 group-hover:text-content"
                  }`}
                >
                  {station.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <p aria-hidden="true" className="ckepi-legible text-center text-sm font-bold text-content sm:hidden">
        <span className="tabular-nums text-ckepi-copper">
          {current + 1}/{stations.length}
        </span>{" "}
        · {stations[current]?.label}
      </p>
      <p className="ckepi-legible mt-1 text-center text-xs font-semibold text-content/85 sm:mt-2 sm:text-sm">{t("steam.route.tapHint")}</p>
    </nav>
  );
}
