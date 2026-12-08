import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { clearLocalPreferences } from "../../utils/localPreferences";
import { PushButton } from "../ui/PushButton";

interface PrivacyDialogProps {
  open: boolean;
  onClose: () => void;
}

const ITEMS = ["noAccount", "noTracking", "local", "thirdParty", "ai"] as const;

/**
 * Plain-language privacy notice for a platform without accounts or cookies. A native modal
 * <dialog>: the page behind becomes inert, Escape and the backdrop close it, focus returns.
 */
export function PrivacyDialog({ open, onClose }: PrivacyDialogProps) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setCleared(false);
      node.showModal();
    }
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="privacy-title"
      onClose={onClose}
      onClick={(event) => {
        // Only the backdrop is the <dialog> itself: the content fills the box.
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[88svh] w-[min(92vw,40rem)] overflow-y-auto rounded-[2rem] border-0 bg-surface-elevated/95 p-0 text-start text-content backdrop:bg-ckepi-space/75 backdrop:backdrop-blur-sm dark:bg-transparent"
    >
      <div className="ckepi-liquid flex flex-col gap-5 rounded-[2rem] p-6 sm:p-8">
        <h2 id="privacy-title" className="text-2xl font-bold leading-tight sm:text-3xl">
          {t("privacy.title")}
        </h2>
        <p className="text-lg leading-relaxed">{t("privacy.lead")}</p>
        <ul className="flex flex-col">
          {ITEMS.map((item) => (
            <li key={item} className="border-t border-border-subtle py-3 text-base leading-relaxed text-content/85">
              {t(`privacy.items.${item}`)}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          <PushButton
            tone="salt"
            onClick={() => {
              clearLocalPreferences();
              setCleared(true);
            }}
          >
            {t("privacy.clear")}
          </PushButton>
          <PushButton tone="copper" onClick={onClose} className="!px-8">
            {t("privacy.close")}
          </PushButton>
        </div>
        <p role="status" className="min-h-6 text-sm font-semibold text-accent">
          {cleared ? t("privacy.cleared") : ""}
        </p>
      </div>
    </dialog>
  );
}
