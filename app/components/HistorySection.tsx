"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, History, Trash2 } from "lucide-react";

import { formatTemperature, timeFormatter } from "../lib/format";
import { MAX_HISTORY_ENTRIES } from "../lib/history";
import { ui } from "../lib/uiStyles";
import { cn } from "../lib/utils";
import type { HistoryEntry } from "../types/history";
import { ExportButton } from "./ExportButton";

type HistorySectionProps = {
  history: HistoryEntry[];
  onClearHistory: () => void;
};

export function HistorySection({
  history,
  onClearHistory,
}: HistorySectionProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const historyCleared = useRef(false);
  const confirmationShown = useRef(false);

  // 按鈕互相取代時會卸載目前焦點所在的元素，因此主動移動焦點。
  useEffect(() => {
    if (confirmingClear) {
      confirmationShown.current = true;
      cancelButtonRef.current?.focus();
    } else if (confirmationShown.current) {
      confirmationShown.current = false;
      // 清除後「清除」按鈕會停用，改聚焦標題。
      (historyCleared.current ? headingRef : clearButtonRef).current?.focus();
      historyCleared.current = false;
    }
  }, [confirmingClear]);

  return (
    <section
      className={cn(ui.panel, "border-t-2 border-t-ink-strong p-5")}
      aria-labelledby="history-title"
    >
      <header className="flex min-w-0 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center text-accent-label">
            <History className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2
              ref={headingRef}
              id="history-title"
              tabIndex={-1}
              className={cn(ui.sectionTitle, "outline-none")}
            >
              轉換紀錄
            </h2>
          </div>
        </div>
        <span className={ui.count}>
          {history.length} / {MAX_HISTORY_ENTRIES}
        </span>
      </header>

      <div className="mt-3.5 flex min-w-0 items-start justify-between gap-4 max-[430px]:flex-col max-[430px]:items-stretch">
        {history.length ? <ExportButton history={history} /> : null}
        {confirmingClear ? (
          <div
            className="flex flex-wrap items-center gap-2 max-[430px]:[&>*]:flex-1"
            role="group"
            aria-label="確認清除紀錄"
          >
            <button
              type="button"
              className={cn(ui.button, ui.dangerButton)}
              onClick={() => {
                historyCleared.current = true;
                onClearHistory();
                setConfirmingClear(false);
              }}
            >
              確認清除
            </button>
            <button
              ref={cancelButtonRef}
              type="button"
              className={cn(ui.button, ui.secondaryButton)}
              onClick={() => setConfirmingClear(false)}
            >
              取消
            </button>
          </div>
        ) : (
          <button
            ref={clearButtonRef}
            type="button"
            onClick={() => setConfirmingClear(true)}
            disabled={!history.length}
            className={cn(ui.button, ui.secondaryButton, "max-[430px]:flex-1")}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            清除
          </button>
        )}
      </div>

      {history.length ? (
        <div className="mt-3">
          {history.map((entry) => (
            <details
              key={entry.id}
              className="group border-t border-edge-subtle"
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-ink-medium [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 flex-col">
                  <strong className="text-detail text-ink-strong">
                    {formatTemperature(entry.value)} {entry.scaleSymbol}
                  </strong>
                  <small className="text-caption text-ink-subtle">
                    {new Date(entry.timestamp).toLocaleDateString("zh-TW")} ·{" "}
                    {timeFormatter.format(new Date(entry.timestamp))}
                  </small>
                </span>
                <ChevronDown
                  className="h-4 w-4 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="grid grid-cols-3 gap-1.5 pb-3">
                {entry.conversions.map((item) => (
                  <span
                    key={`${entry.id}-${item.code}`}
                    className="min-w-0 bg-surface-soft p-2 text-center"
                  >
                    <small className="block [overflow-wrap:anywhere] text-caption">
                      {item.symbol}
                    </small>
                    <b className="block [overflow-wrap:anywhere] text-caption">
                      {formatTemperature(item.result)}
                    </b>
                  </span>
                ))}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <div className={cn(ui.emptyState, "mt-3")}>
          加入紀錄後，最近 {MAX_HISTORY_ENTRIES} 筆會保存在此裝置。
        </div>
      )}
    </section>
  );
}
