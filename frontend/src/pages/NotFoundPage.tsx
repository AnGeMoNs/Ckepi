import { motion, useReducedMotion } from "framer-motion";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { PaperPlanetImage } from "../components/ui/PaperPlanetImage";

/**
 * Custom 404, served by the host with a real 404 status (dist/404.html). The three cardboard
 * worlds are where they always are; only the page that was asked for is missing.
 */
export function NotFoundPage() {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());

  useEffect(() => {
    document.title = t("notFound.documentTitle");
  }, [t]);

  return (
    <main id="main-content" className="ckepi-space-rail ckepi-space-page relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-6 pb-28 pt-16 text-center text-ckepi-salt">
      <div aria-hidden="true" className="flex items-end justify-center gap-4 sm:gap-8">
        {(["earth", "moon", "mars"] as const).map((world, index) => (
          <motion.span
            key={world}
            className={index === 1 ? "self-start" : ""}
            initial={reduceMotion ? false : { opacity: 0, y: 24, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: reduceMotion ? 0 : 0.15 + index * 0.15, type: "spring", stiffness: 160, damping: 14 }}
          >
            <PaperPlanetImage planet={world} className={index === 1 ? "h-16 w-16 sm:h-24 sm:w-24" : "h-24 w-24 sm:h-36 sm:w-36"} />
          </motion.span>
        ))}
      </div>
      <p className="mt-8 text-7xl font-bold tabular-nums leading-none text-ckepi-copper sm:text-8xl">{t("notFound.code")}</p>
      <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">{t("notFound.title")}</h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-ckepi-salt/85 sm:text-xl">{t("notFound.body")}</p>
      <a href="/" className="ckepi-push ckepi-push-copper mt-10 !px-8">
        {t("notFound.home")}
      </a>
    </main>
  );
}
