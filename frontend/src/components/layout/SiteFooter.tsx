import { useState } from "react";
import { useTranslation } from "react-i18next";

import { CardboardButton } from "../ui/CardboardButton";
import { PrivacyDialog } from "./PrivacyDialog";

/** Opens the privacy notice. Used by the app footer and by the home page, so it is one tap away everywhere. */
export function PrivacyNoticeButton({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <CardboardButton onClick={() => setOpen(true)} aria-haspopup="dialog" className={className}>
        {t("privacy.open")}
      </CardboardButton>
      <PrivacyDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Closing line of the app: what Ckepi does not collect, and the full privacy notice. */
export function SiteFooter() {
  const { t } = useTranslation();
  return (
    <footer className="mx-auto flex max-w-screen-2xl flex-col items-center justify-center gap-3 px-4 pb-28 pt-10 text-center sm:flex-row sm:gap-5 lg:pb-12">
      <p className="text-base font-semibold text-content-muted">{t("privacy.badge")}</p>
      <PrivacyNoticeButton />
    </footer>
  );
}
