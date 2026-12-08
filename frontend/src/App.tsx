import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppBackdrop } from "./components/ui/AppBackdrop";
import { HomePage } from "./pages/HomePage";
import { IntroStoryPage } from "./pages/IntroStoryPage";
import type { ReadingMode, ThemeMode } from "./types/analog";
import { savePreference } from "./utils/localPreferences";

// The software loads only after the intro, so the home stays light.
const Header = lazy(() =>
  import("./components/layout/Header").then((m) => ({ default: m.Header }))
);
const ExplorerPage = lazy(() =>
  import("./pages/ExplorerPage").then((m) => ({ default: m.ExplorerPage }))
);
const LearnDialog = lazy(() =>
  import("./components/worlds/LearnDialog").then((m) => ({ default: m.LearnDialog }))
);
const SiteFooter = lazy(() =>
  import("./components/layout/SiteFooter").then((m) => ({ default: m.SiteFooter }))
);

type View = "home" | "story" | "app";

/** Home → presentation (?view=intro) → software. Shared links (?site=, ?tab=, ?profile=, ?mode=) open the software directly. */
function viewFromLocation(): View {
  if (typeof window === "undefined") return "home";
  const params = new URLSearchParams(window.location.search);
  if (params.get("view") === "intro") return "story";
  return ["view", "site", "tab", "profile", "mode"].some((key) => params.has(key)) ? "app" : "home";
}

const THEME_STORAGE_KEY = "ckepi-theme" as const;
const MODE_STORAGE_KEY = "ckepi-reading-mode" as const;

function parseModeParam(raw: string | null): ReadingMode | null {
  if (!raw) return null;
  const val = raw.toLowerCase();
  if (val === "explorer" || val === "student" || val === "divulgacion") return "explorer";
  if (val === "mission" || val === "science" || val === "scientific") return "mission";
  return null;
}

function getInitialReadingMode(): ReadingMode {
  if (typeof window === "undefined") return "explorer";
  const params = new URLSearchParams(window.location.search);
  const fromUrl = parseModeParam(params.get("mode"));
  if (fromUrl) return fromUrl;
  const tabParam = params.get("tab");
  if (tabParam === "learn" || tabParam === "plan") return "explorer";
  if (tabParam === "evidence") return "mission";
  try {
    const stored = parseModeParam(window.localStorage.getItem(MODE_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Ignore storage access errors
  }
  // Preserve scientific mode if opening a deep technical query directly
  if (["site", "profile", "cell"].some((key) => params.has(key))) {
    return "mission";
  }
  return "explorer";
}

function getInitialTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  // Brand default is dark so the jump from the intro into the app stays coherent.
  return "dark";
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [readingMode, setReadingMode] = useState<ReadingMode>(getInitialReadingMode);
  const [view, setView] = useState<View>(viewFromLocation);
  const [showSteamModal, setShowSteamModal] = useState(false);

  const handleChangeReadingMode = (nextMode: ReadingMode) => {
    setReadingMode(nextMode);
    savePreference(MODE_STORAGE_KEY, nextMode);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", nextMode === "explorer" ? "student" : "science");
      window.history.replaceState({}, "", url.toString());
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setView(viewFromLocation());
      const params = new URLSearchParams(window.location.search);
      const fromUrl = parseModeParam(params.get("mode"));
      if (fromUrl) setReadingMode(fromUrl);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const goTo = (next: View, overrideMode?: ReadingMode) => {
    const targetMode = overrideMode ?? readingMode;
    if (overrideMode) {
      setReadingMode(overrideMode);
      savePreference(MODE_STORAGE_KEY, overrideMode);
    }
    const url = new URL(window.location.href);
    url.searchParams.set("view", next === "story" ? "intro" : "app");
    url.searchParams.set("mode", targetMode === "explorer" ? "student" : "science");
    window.history.pushState({}, "", url.toString());
    setView(next);
    window.scrollTo({ top: 0 });
  };

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  // Stored only when the person flips the switch: nothing is written on a first visit.
  const toggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    savePreference(THEME_STORAGE_KEY, next);
  };

  useEffect(() => {
    document.documentElement.lang = i18n.language.slice(0, 2) || "es";
  }, [i18n.language]);

  if (view === "home") {
    return <HomePage onEnter={(target) => goTo("app", target === "explore" ? "explorer" : "mission")} />;
  }
  if (view === "story") {
    return <IntroStoryPage onEnter={() => goTo("app")} />;
  }

  return (
    <div className="ckepi-product relative isolate min-h-screen bg-surface text-content transition-colors">
      <AppBackdrop />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-foreground focus:shadow-lg"
      >
        {t("nav.skipToContent")}
      </a>
      <Suspense fallback={<div className="min-h-screen bg-ckepi-space" aria-busy="true" />}>
        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          readingMode={readingMode}
          onChangeReadingMode={handleChangeReadingMode}
          onOpenSteamModal={() => setShowSteamModal(true)}
        />
        <ExplorerPage
          theme={theme}
          readingMode={readingMode}
          onChangeReadingMode={handleChangeReadingMode}
        />
        <SiteFooter />
        {showSteamModal && (
          <LearnDialog
            world="mars"
            sites={[]}
            onClose={() => setShowSteamModal(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

