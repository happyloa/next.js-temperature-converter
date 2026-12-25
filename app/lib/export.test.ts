import { describe, expect, it } from "vitest";

import { historyToCsv } from "./export";
import { createConversions, getScale } from "./temperature";

describe("historyToCsv", () => {
  it("exports clean conversion values", () => {
    const scale = getScale("celsius");
    const csv = historyToCsv([
      {
        id: "1",
        timestamp: "2026-07-10T04:00:00.000Z",
        scale: scale.code,
        scaleLabel: scale.label,
        scaleSymbol: scale.symbol,
        value: 25,
        conversions: createConversions(scale, 25),
      },
    ]);

    const [header, row] = csv.split("\n");
    expect(header.startsWith("時間,攝氏")).toBe(true);
    expect(row.endsWith(",25,77,298.15,536.67,20,8.25")).toBe(true);
    expect(historyToCsv([])).toBe("");
  });
});
