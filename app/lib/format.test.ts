import { describe, expect, it } from "vitest";

import {
  clamp,
  formatLocalClock,
  formatLocalWeekday,
  formatOptionalMetric,
  formatTemperature,
  formatUtcOffset,
  parseLocalDate,
  toInputString,
} from "./format";

describe("format helpers", () => {
  it("formats and normalizes temperature values", () => {
    expect(formatTemperature(1234.567)).toBe("1,234.57");
    expect(toInputString(1.234567)).toBe("1.234567");
    expect(toInputString(1.2345678901234)).toBe("1.234567890123");
    expect(toInputString(76.99999999999994)).toBe("77");
    expect(toInputString(1e-7)).toBe("0.0000001");
    expect(toInputString(1e21)).toBe("1000000000000000000000");
    expect(toInputString(Number.NaN)).toBe("");
    expect(clamp(20, 0, 10)).toBe(10);
    expect(clamp(-5, 0, 10)).toBe(0);
  });

  it("formats optional metrics and UTC offsets", () => {
    expect(formatOptionalMetric(12.5, "°C")).toBe("12.5°C");
    expect(formatOptionalMetric(Number.NaN, "°C")).toBe("--°C");
    expect(formatUtcOffset("+08:00")).toBe("UTC+08:00");
    expect(formatUtcOffset(null)).toBe("UTC±00:00");
  });

  it("shows the clock and weekday of the given timezone", () => {
    const lateFridayUtc = "2026-07-10T20:30:00.000Z";
    expect(formatLocalClock(lateFridayUtc, "Asia/Taipei")).toContain("04:30");
    expect(formatLocalWeekday(lateFridayUtc, "UTC")).toBe("週五");
    expect(formatLocalWeekday(lateFridayUtc, "Asia/Taipei")).toBe("週六");
  });

  it("safely handles invalid times and timezones", () => {
    expect(formatLocalClock("not-a-date", "Asia/Taipei")).toBe("not-a-date");
    expect(formatLocalWeekday("not-a-date", "Asia/Taipei")).toBeNull();
    expect(formatLocalWeekday("2026-07-10T20:30:00.000Z", "Nope")).toBeNull();
  });

  it("parses calendar dates in local time without a UTC day shift", () => {
    const date = parseLocalDate("2026-07-10");
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([
      2026, 6, 10,
    ]);
    expect(date.getHours()).toBe(0);
  });

  it("never shows a negative zero", () => {
    expect(formatTemperature(-0)).toBe("0");
    expect(formatTemperature(-0.004)).toBe("0");
    expect(formatTemperature(-5.5)).toBe("-5.5");
  });
});
