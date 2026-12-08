import { motion, useReducedMotion } from "framer-motion";
import { useState, type ReactNode } from "react";

// Four stars leave the chosen piece at these angles (degrees) and slight delays (s).
const GLINTS = [
  { angle: -62, delay: 0, tone: "bg-ckepi-sulfur" },
  { angle: 18, delay: 0.07, tone: "bg-ckepi-copper" },
  { angle: 128, delay: 0.03, tone: "bg-ckepi-sulfur" },
  { angle: 214, delay: 0.1, tone: "bg-ckepi-copper" },
] as const;

interface FloatingArtProps {
  selected: boolean;
  /** Shared id: the pool of light glides from the old choice to the new one. */
  glowId: string;
  /** The cardboard art (a planet, a pictogram, a map). Decorative. */
  children: ReactNode;
  /** Size box of the art, as Tailwind classes. Square boxes give a round ring of light. */
  artClassName?: string;
  /** How far the sparkle's stars fly, in px; about two thirds of the art's width. */
  sparkleReach?: number;
  /** Position in its row, so neighbours do not bob in step. */
  index?: number;
}

/**
 * The selection look without a card: the piece floats, and when it is chosen it rises over a
 * pool of light with a ring of light orbiting it, wobbles like liquid and throws a small sparkle.
 * The sparkle plays when the choice changes, never on page load. With reduced motion it keeps
 * the light and the size change only.
 */
export function FloatingArt({
  selected,
  glowId,
  children,
  artClassName = "h-20 w-20",
  sparkleReach = 52,
  index = 0,
}: FloatingArtProps) {
  const reduceMotion = Boolean(useReducedMotion());
  // Counts the times this piece became the chosen one since it appeared.
  const [burst, setBurst] = useState(0);
  const [wasSelected, setWasSelected] = useState(selected);
  if (selected !== wasSelected) {
    setWasSelected(selected);
    if (selected) setBurst(burst + 1);
  }

  return (
    <span className={`relative grid place-items-center ${artClassName}`}>
      {selected && (
        <motion.span
          layoutId={glowId}
          aria-hidden="true"
          className="ckepi-orbit-glow"
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 240, damping: 26 }}
        />
      )}

      {selected && burst > 0 && !reduceMotion && (
        <span key={burst} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
          <motion.span
            className="absolute inset-0 rounded-full border-2 border-accent/70"
            initial={{ scale: 0.7, opacity: 0.9 }}
            animate={{ scale: 1.6, opacity: 0 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.15 }}
          />
          {GLINTS.map(({ angle, delay, tone }) => {
            const rad = (angle * Math.PI) / 180;
            return (
              <motion.span
                key={angle}
                className={`ckepi-glint absolute left-1/2 top-1/2 -ml-2 -mt-2 h-4 w-4 ${tone}`}
                initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
                animate={{
                  x: Math.cos(rad) * sparkleReach,
                  y: Math.sin(rad) * sparkleReach,
                  scale: [0, 1.25, 0],
                  opacity: [1, 1, 0],
                  rotate: 90,
                }}
                transition={{ duration: 0.9, ease: "easeOut", delay: 0.18 + delay }}
              />
            );
          })}
        </span>
      )}

      {/* Idle float: every piece drifts a little, the chosen one a little more. */}
      <motion.span
        className="relative z-10 block h-full w-full"
        animate={reduceMotion ? undefined : { y: selected ? [0, -8, 0] : [0, -3, 0] }}
        transition={{ duration: selected ? 4.4 : 6, repeat: Infinity, ease: "easeInOut", delay: index * 0.55 }}
      >
        <motion.span
          className="block h-full w-full"
          initial={false}
          animate={
            reduceMotion
              ? { scale: selected ? 1 : 0.84, opacity: selected ? 1 : 0.75 }
              : selected
                ? { scale: [0.88, 1.16, 0.95, 1.04, 1], rotate: [0, -6, 4, -1, 0], opacity: 1 }
                : { scale: 0.84, rotate: 0, opacity: 0.75 }
          }
          transition={{ duration: selected ? 0.75 : 0.3, ease: "easeOut" }}
        >
          {children}
        </motion.span>
      </motion.span>
    </span>
  );
}

interface FloatingChoiceProps extends Omit<FloatingArtProps, "children"> {
  onSelect: () => void;
  /** The cardboard art (a planet or a pictogram). Decorative: the label names the button. */
  art: ReactNode;
  label: ReactNode;
  className?: string;
}

/** A choice without a card: only the floating cardboard piece and its name. */
export function FloatingChoice({ selected, onSelect, art, label, className = "", ...artProps }: FloatingChoiceProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`group relative flex min-h-11 flex-col items-center gap-3 rounded-3xl px-2 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <FloatingArt selected={selected} {...artProps}>
        {art}
      </FloatingArt>
      <span
        className={`ckepi-legible max-w-[11rem] text-sm font-bold leading-snug transition-colors sm:text-base ${
          selected ? "text-content" : "text-content/75 group-hover:text-content"
        }`}
      >
        {label}
      </span>
    </button>
  );
}
