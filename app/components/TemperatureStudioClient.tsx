"use client";

import { useHistoryStore } from "../hooks/useHistoryStore";
import { useTemperatureConversion } from "../hooks/useTemperatureConversion";
import { useTransientState } from "../hooks/useTransientState";
import { copyText } from "../lib/clipboard";
import { TEMPERATURE_PRESETS } from "../lib/temperature";
import { ui } from "../lib/uiStyles";
import type { CopyStatus, TemperatureScaleCode } from "../types/temperature";
import { HeroSection } from "./HeroSection";
import { HistorySection } from "./HistorySection";
import { InsightsSection } from "./InsightsSection";
import { TemperatureInputCard } from "./TemperatureInputCard";

export function TemperatureStudioClient() {
  const converter = useTemperatureConversion();
  const { history, addHistoryEntry, clearHistory } = useHistoryStore();
  const [copyStatus, showCopyStatus] = useTransientState<CopyStatus | null>(
    null,
    1800,
  );

  const handleAddHistory = () => {
    const now = new Date();
    const entry = converter.createHistoryEntry({
      id: `${now.getTime()}-${Math.random().toString(16).slice(2, 8)}`,
      timestamp: now.toISOString(),
    });
    if (entry) addHistoryEntry(entry);
  };

  const handleCopy = async (text: string, code: TemperatureScaleCode) => {
    try {
      await copyText(text);
      showCopyStatus({ code, succeeded: true });
    } catch (error) {
      console.error("Failed to copy", error);
      showCopyStatus({ code, succeeded: false });
    }
  };

  return (
    <main id="main-content" className={ui.pageShell}>
      <div className={ui.workspace}>
        <HeroSection
          presets={TEMPERATURE_PRESETS}
          onPresetSelect={converter.handlePresetSelect}
        />

        <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <TemperatureInputCard
            converter={converter}
            onAddHistory={handleAddHistory}
            copyStatus={copyStatus}
            onCopy={handleCopy}
          />

          <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-28">
            <InsightsSection insights={converter.insights} />
            <HistorySection history={history} onClearHistory={clearHistory} />
          </aside>
        </div>
      </div>
    </main>
  );
}
