import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ExportButton } from "./ExportButton";
import { HistorySection } from "./HistorySection";
import { SegmentedControl } from "./SegmentedControl";
import { ConversionResults } from "./temperature/ConversionResults";
import type { HistoryEntry } from "../types/history";

const history: HistoryEntry[] = [
  {
    id: "entry-1",
    timestamp: "2026-07-25T12:00:00.000Z",
    scale: "celsius",
    scaleLabel: "攝氏 (°C)",
    scaleSymbol: "°C",
    value: 25,
    conversions: [],
  },
];

describe("UI accessibility feedback", () => {
  it("uses a labelled action group instead of incomplete menu semantics", () => {
    render(<ExportButton history={history} />);

    fireEvent.click(screen.getByRole("button", { name: "匯出" }));

    expect(screen.getByRole("group", { name: "匯出選項" })).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.querySelector('button[aria-hidden="true"]')).toHaveProperty(
      "tabIndex",
      -1,
    );
  });

  it.each([
    [true, "已複製華氏 (°F)結果。"],
    [false, "無法複製華氏 (°F)結果。"],
  ])("announces a copy result (succeeded: %s)", (succeeded, message) => {
    render(
      <ConversionResults
        scale="celsius"
        conversions={[
          {
            code: "fahrenheit",
            label: "華氏 (°F)",
            symbol: "°F",
            result: 77,
            toKelvin: vi.fn(),
            fromKelvin: vi.fn(),
          },
        ]}
        copyStatus={{ code: "fahrenheit", succeeded }}
        validationError={null}
        mood={{ title: "舒適區間", description: "" }}
        onCopy={vi.fn()}
      />,
    );

    expect(
      screen
        .getAllByRole("status")
        .some((status) => status.textContent === message),
    ).toBe(true);
  });

  it("moves focus through the clear-history confirmation", () => {
    const onClearHistory = vi.fn();
    render(
      <HistorySection history={history} onClearHistory={onClearHistory} />,
    );
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByRole("button", { name: "清除" }));
    const cancel = screen.getByRole("button", { name: "取消" });
    expect(document.activeElement).toBe(cancel);

    fireEvent.click(cancel);
    const clear = screen.getByRole("button", { name: "清除" });
    expect(document.activeElement).toBe(clear);

    fireEvent.click(clear);
    fireEvent.click(screen.getByRole("button", { name: "確認清除" }));
    expect(onClearHistory).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "轉換紀錄" }),
    );
  });

  it("keeps a disabled segmented control focusable but inert", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="預報天數"
        options={[
          { value: 7, label: "7 天" },
          { value: 14, label: "14 天" },
        ]}
        value={7}
        onChange={onChange}
        disabled
      />,
    );
    const option = screen.getByRole("radio", { name: "14 天" });

    expect(option.getAttribute("aria-disabled")).toBe("true");
    expect(option).toHaveProperty("disabled", false);
    fireEvent.click(option);
    fireEvent.keyDown(option, { key: "ArrowRight" });
    expect(onChange).not.toHaveBeenCalled();
  });
});
