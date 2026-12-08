import { useEffect, useRef, type ReactNode } from "react";

interface FadeScrollProps {
  children: ReactNode;
  className?: string;
  /** Classes for the content box, e.g. to centre short content in a tall area. */
  innerClassName?: string;
}

/**
 * A scroll area without the grey system bar: a thin see-through thumb, and the content fades out
 * at the edge where more is hidden, so it is clear there is something to scroll to.
 */
export function FadeScroll({ children, className = "", innerClassName = "" }: FadeScrollProps) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    const inner = content.current;
    if (!el || !inner) return;
    const update = () => {
      const hidden = el.scrollHeight - el.clientHeight;
      el.dataset.moreAbove = String(el.scrollTop > 2);
      el.dataset.moreBelow = String(hidden - el.scrollTop > 2);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // The box can change size, and so can what is inside it (an answer arriving, an image loading).
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(el);
    observer?.observe(inner);
    return () => {
      el.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={box} className={`ckepi-scroll ${className}`}>
      <div ref={content} className={innerClassName}>
        {children}
      </div>
    </div>
  );
}
