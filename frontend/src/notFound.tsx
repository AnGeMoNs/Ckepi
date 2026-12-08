// Entry of dist/404.html: the host answers unknown paths with this page and a 404 status.
import "@fontsource-variable/public-sans";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./i18n";
import "./index.css";
import { NotFoundPage } from "./pages/NotFoundPage";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <NotFoundPage />
    </StrictMode>
  );
}
