import { ParamIcon, type ParamIconName } from "../ui/ParamIcon";

/** Cardboard piece of each mission station (the same family as Explorar's variables). */
const ICON: Partial<Record<string, ParamIconName>> = {
  observe: "relief",
  measure: "slope",
  compare: "soil",
  different: "gravity",
};
const IMAGE: Partial<Record<string, string>> = {
  decide: "/img/science-accessories/ckepi-pin-location.webp",
  questions: "/img/controls/ckepi-pin-hex-v1.webp",
};

export function StationArt({ id, className = "h-14 w-14" }: { id: string; className?: string }) {
  const icon = ICON[id];
  if (icon) return <ParamIcon name={icon} className={className} />;
  return (
    <img
      src={IMAGE[id] ?? IMAGE.questions}
      alt=""
      width={256}
      height={256}
      draggable={false}
      decoding="async"
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}
