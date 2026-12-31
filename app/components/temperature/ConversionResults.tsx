import { Check, Copy, X } from "lucide-react";

import { formatTemperature } from "../../lib/format";
import { TEMPERATURE_SCALES } from "../../lib/temperature";
import { ui } from "../../lib/uiStyles";
import { cn } from "../../lib/utils";
import type {
  CopyStatus,
  TemperatureConversion,
  TemperatureScaleCode,
  ThermalMood,
} from "../../types/temperature";

type ConversionResultsProps = {
  scale: TemperatureScaleCode;
  conversions: TemperatureConversion[];
  copyStatus: CopyStatus | null;
  validationError: string | null;
  mood: ThermalMood;
  onCopy: (text: string, code: TemperatureScaleCode) => void | Promise<void>;
};

export function ConversionResults({
  scale,
  conversions,
  copyStatus,
  validationError,
  mood,
  onCopy,
}: ConversionResultsProps) {
  const resultSummary = conversions.length
    ? `轉換完成，共 ${conversions.length} 種溫標結果。`
    : (validationError ?? "等待有效的溫度輸入。");
  const copiedConversion = conversions.find(
    (conversion) => conversion.code === copyStatus?.code,
  );
  const copyMessage = !copiedConversion
    ? ""
    : copyStatus?.succeeded
      ? `已複製${copiedConversion.label}結果。`
      : `無法複製${copiedConversion.label}結果。`;

  return (
    <div className="mt-6 border-t border-edge-subtle pt-5">
      <div className={ui.headingRow}>
        <div>
          <h2 className={ui.sectionTitle}>即時轉換結果</h2>
        </div>
        <span className={ui.count}>
          {conversions.length} / {TEMPERATURE_SCALES.length}
        </span>
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {resultSummary}
      </div>
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {copyMessage}
      </div>
      {conversions.length ? (
        <ul className="mt-5 grid list-none grid-cols-1 gap-px border border-edge-subtle bg-edge-subtle sm:grid-cols-2 xl:grid-cols-3">
          {conversions.map((conversion) => (
            <li
              key={conversion.code}
              className={cn(
                "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3 border-t-2 p-4",
                conversion.code === scale
                  ? "border-accent-label bg-surface-medium"
                  : "border-transparent bg-surface-strong",
              )}
            >
              <div className="col-start-1 flex min-w-0 flex-col text-detail text-ink-medium">
                <span>{conversion.label}</span>
                {conversion.code === "celsius" ? (
                  <small className="text-caption text-ink-subtle">
                    {mood.title}
                  </small>
                ) : null}
              </div>
              <strong className="col-start-1 text-left text-[2rem] font-normal leading-tight tracking-tight text-ink-strong [overflow-wrap:anywhere]">
                {formatTemperature(conversion.result)}
                <span className="ml-1 text-xs text-ink-subtle">
                  {conversion.symbol}
                </span>
              </strong>
              <button
                type="button"
                onClick={() =>
                  onCopy(
                    `${formatTemperature(conversion.result)} ${conversion.symbol}`,
                    conversion.code,
                  )
                }
                className={cn(
                  ui.iconButton,
                  "col-start-2 row-span-2 row-start-1",
                )}
                aria-label={`複製${conversion.label}結果`}
                title={`複製${conversion.label}結果`}
              >
                {copyStatus?.code !== conversion.code ? (
                  <Copy className="h-4 w-4" aria-hidden />
                ) : copyStatus.succeeded ? (
                  <Check className="h-4 w-4 text-accent-label" aria-hidden />
                ) : (
                  <X className="h-4 w-4 text-error-ink" aria-hidden />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={ui.emptyState}>輸入有效溫度後顯示六種換算結果。</div>
      )}
    </div>
  );
}
