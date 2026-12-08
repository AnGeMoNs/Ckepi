import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PushButton } from "../ui/PushButton";

function CrashNotice() {
  const { t } = useTranslation();
  return (
    <main role="alert" className="flex min-h-[100svh] flex-col items-center justify-center gap-6 bg-ckepi-space px-6 text-center text-ckepi-salt">
      <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t("appError.title")}</h1>
      <p className="max-w-xl text-lg leading-relaxed text-ckepi-salt/85">{t("appError.body")}</p>
      <PushButton tone="copper" onClick={() => window.location.reload()} className="!px-8">
        {t("appError.reload")}
      </PushButton>
    </main>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/** Last line of defence: a render error shows a friendly page instead of a blank screen. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Ckepi render error", error, info.componentStack);
  }

  render(): ReactNode {
    return this.state.failed ? <CrashNotice /> : this.props.children;
  }
}
