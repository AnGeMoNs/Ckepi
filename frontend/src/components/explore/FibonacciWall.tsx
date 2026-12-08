import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

import { FadeScroll } from "../ui/FadeScroll";

export type WallSize = 1 | 2 | 3 | 5;
export type PreviewSize = Exclude<WallSize, 5>;

/**
 * Takya's Fibonacci grid (5-3-3-2-2-1-1-1-1) on an 8×8 base inside a 16:9 frame: [x, y, size]
 * in grid units. The free 3×3 corner (5, 5) holds the guide. Any block keeps the frame's
 * proportion, so every piece is the same shape at a different scale.
 */
export const WALL_SLOTS: readonly (readonly [number, number, WallSize])[] = [
  [0, 0, 5],
  [5, 0, 3],
  [0, 5, 3],
  [5, 3, 2],
  [3, 5, 2],
  [7, 3, 1],
  [7, 4, 1],
  [3, 7, 1],
  [4, 7, 1],
];

export interface WallTile<T extends string> {
  id: T;
  title: string;
  /** The interactive view, mounted only while the block is the big one. */
  full: () => ReactNode;
  /** What a small block shows. No buttons inside: the whole block is the button. */
  preview: (size: PreviewSize) => ReactNode;
  /** The full view needs a fixed height (maps and globes). */
  fill?: boolean;
}

interface FibonacciWallProps<T extends string> {
  tiles: WallTile<T>[];
  /** Tile ids by slot; slot 0 is the big block. */
  order: T[];
  onOrderChange: (order: T[]) => void;
  /** Wide screens use the 16:9 wall (and drag); narrow ones read the blocks top to bottom. */
  wide: boolean;
  reduceMotion: boolean;
  guide: ReactNode;
  label: string;
  bringLabel: (title: string) => string;
  busy?: boolean;
}

function slotSize(slot: number, wide: boolean): WallSize {
  if (wide) return WALL_SLOTS[slot]?.[2] ?? 1;
  return slot === 0 ? 5 : slot <= 2 ? 3 : 1;
}

/**
 * A wall of liquid-glass blocks in Fibonacci proportion. Tap a block to bring it to the big
 * place; on wide screens a block can also be dragged onto another place to swap them. Blocks
 * glide (left/top/width/height) and a dropped block glides from where it was let go.
 */
export function FibonacciWall<T extends string>({
  tiles,
  order,
  onOrderChange,
  wide,
  reduceMotion,
  guide,
  label,
  bringLabel,
  busy = false,
}: FibonacciWallProps<T>) {
  const grid = useRef<HTMLDivElement>(null);
  const bigRef = useRef<HTMLElement>(null);
  const cells = useRef(new Map<T, HTMLDivElement>());
  const drag = useRef<{ id: T; x: number; y: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const promoted = useRef(false);
  const [dragging, setDragging] = useState<T | null>(null);
  const [target, setTarget] = useState<number | null>(null);

  const swap = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    onOrderChange(next);
  };

  // After a block is brought to the centre, the reading continues there (narrow screens scroll to it).
  const bigId = order[0];
  useEffect(() => {
    if (!promoted.current) return;
    promoted.current = false;
    const node = bigRef.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    if (!wide) node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, [bigId, wide, reduceMotion]);

  const slotAt = (clientX: number, clientY: number): number => {
    const box = grid.current?.getBoundingClientRect();
    if (!box) return -1;
    const x = ((clientX - box.left) / box.width) * 8;
    const y = ((clientY - box.top) / box.height) * 8;
    return WALL_SLOTS.findIndex(([sx, sy, size]) => x >= sx && x < sx + size && y >= sy && y < sy + size);
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>, id: T) => {
    const current = drag.current;
    drag.current = null;
    const cell = cells.current.get(id);
    // Same commit as the state below: the eased transform glides the block from the drop point.
    if (cell) cell.style.transform = "";
    setDragging(null);
    setTarget(null);
    if (!current?.moved) return;
    skipClick.current = true;
    window.setTimeout(() => {
      skipClick.current = false;
    }, 0);
    if (event.type === "pointercancel") return;
    swap(order.indexOf(id), slotAt(event.clientX, event.clientY));
  };

  return (
    <section className="ckepi-wall" aria-label={label} aria-busy={busy}>
      <div className="ckepi-wall-aurora" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div ref={grid} className={`ckepi-wall-grid transition-opacity duration-300 ${busy ? "opacity-70" : "opacity-100"}`}>
        {tiles.map((tile) => {
          const slot = order.indexOf(tile.id);
          if (slot < 0) return null;
          const size = slotSize(slot, wide);
          const big = slot === 0;
          return (
            <div
              key={tile.id}
              ref={(node) => {
                if (node) cells.current.set(tile.id, node);
                else cells.current.delete(tile.id);
              }}
              className="ckepi-wall-cell"
              data-slot={slot}
              data-size={size}
              data-fill={big && tile.fill ? "true" : undefined}
              data-dragging={dragging === tile.id ? "true" : undefined}
              data-target={target === slot && dragging !== null && dragging !== tile.id ? "true" : undefined}
            >
              {big ? (
                <section
                  ref={bigRef}
                  tabIndex={-1}
                  aria-label={tile.title}
                  className="ckepi-wall-tile ckepi-liquid ckepi-liquid-glow flex h-full min-h-0 flex-col gap-4 rounded-[1.75rem] p-4 focus-visible:outline-none sm:p-6"
                >
                  <h3 className="text-xl font-bold leading-tight text-content text-balance sm:text-2xl">{tile.title}</h3>
                  {tile.fill ? (
                    <div className="flex min-h-0 flex-1 flex-col">{tile.full()}</div>
                  ) : (
                    <FadeScroll className="min-h-0 flex-1 pr-2" innerClassName="flex min-h-full flex-col justify-center">
                      {tile.full()}
                    </FadeScroll>
                  )}
                </section>
              ) : (
                <button
                  type="button"
                  aria-label={bringLabel(tile.title)}
                  className="ckepi-wall-tile ckepi-liquid group h-full w-full overflow-hidden rounded-[1.5rem] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  onClick={() => {
                    if (skipClick.current) return;
                    promoted.current = true;
                    swap(slot, 0);
                  }}
                  onPointerDown={(event) => {
                    if (!wide || event.button !== 0) return;
                    drag.current = { id: tile.id, x: event.clientX, y: event.clientY, moved: false };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const current = drag.current;
                    if (!current || current.id !== tile.id) return;
                    const dx = event.clientX - current.x;
                    const dy = event.clientY - current.y;
                    if (!current.moved && Math.hypot(dx, dy) < 10) return;
                    current.moved = true;
                    const cell = cells.current.get(tile.id);
                    if (cell) cell.style.transform = `translate(${dx}px, ${dy}px)`;
                    setDragging(tile.id);
                    setTarget(slotAt(event.clientX, event.clientY));
                  }}
                  onPointerUp={(event) => endDrag(event, tile.id)}
                  onPointerCancel={(event) => endDrag(event, tile.id)}
                >
                  {tile.preview(size as PreviewSize)}
                </button>
              )}
            </div>
          );
        })}
        <div className="ckepi-wall-guide">{guide}</div>
      </div>
    </section>
  );
}
