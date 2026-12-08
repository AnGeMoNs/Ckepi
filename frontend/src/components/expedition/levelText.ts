import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Level } from "./types";

/**
 * Wording for the chosen reading level. Intermedio ("teen") reads the shared keys; Simple ("kid")
 * and Técnico ("adult") read their own wording under `expedition.levelText.<level>.<key>` and fall
 * back to the shared text where a level has nothing of its own. The numbers are the same at every
 * level: only how they are explained changes.
 */
export function useLevelText(level: Level) {
  const { t, i18n } = useTranslation();
  return useMemo(() => {
    const own = (key: string) => `expedition.levelText.${level}.${key}`;
    const has = (key: string) => level !== "teen" && i18n.exists(own(key));
    return {
      /** The level's own wording when it has one, otherwise the shared text. */
      text: (sharedKey: string, levelKey: string, params?: Record<string, string>) =>
        has(levelKey) ? t(own(levelKey), params) : t(sharedKey, params),
      /** A line only some levels add (method, units, provenance for Técnico); null for the others. */
      extra: (levelKey: string, params?: Record<string, string>) => (has(levelKey) ? t(own(levelKey), params) : null),
    };
  }, [level, t, i18n]);
}
