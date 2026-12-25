import { describe, expect, it } from "vitest";

import {
  TEMPERATURE_SCALES,
  createConversions,
  getMinimumTemperature,
  getScale,
  getTemperatureRange,
  getThermalInsights,
  getThermalMood,
  normalizeNumericInput,
} from "./temperature";

describe("temperature conversion", () => {
  it("converts the Celsius freezing point into every supported scale", () => {
    const celsius = getScale("celsius");
    const results = createConversions(celsius, 0);
    const valueFor = (code: string) =>
      results.find((item) => item.code === code)?.result;

    expect(valueFor("celsius")).toBeCloseTo(0);
    expect(valueFor("fahrenheit")).toBeCloseTo(32);
    expect(valueFor("kelvin")).toBeCloseTo(273.15);
    expect(valueFor("rankine")).toBeCloseTo(491.67);
    expect(valueFor("reaumur")).toBeCloseTo(0);
    expect(valueFor("newton")).toBeCloseTo(0);
  });

  it("round-trips each scale through Kelvin", () => {
    for (const scale of TEMPERATURE_SCALES) {
      expect(scale.fromKelvin(scale.toKelvin(25))).toBeCloseTo(25, 8);
    }
  });

  it("returns physical minimums and scenario-specific slider ranges", () => {
    const celsius = getScale("celsius");
    const fahrenheit = getScale("fahrenheit");

    expect(getMinimumTemperature(celsius)).toBeCloseTo(-273.15);
    expect(getMinimumTemperature(fahrenheit)).toBeCloseTo(-459.67);
    expect(getTemperatureRange(celsius, "daily")).toEqual({
      min: -50,
      max: 60,
      step: 0.25,
    });
    expect(getTemperatureRange(celsius, "cooking")).toEqual({
      min: -50,
      max: 300,
      step: 0.5,
    });
  });

  it("classifies sub-zero temperatures as below freezing", () => {
    expect(getThermalMood(-5).title).toBe("冰點以下");
    expect(getThermalMood(20).title).toBe("舒適區間");
    expect(getThermalMood(Number.NaN).title).toBe("等待輸入");
  });

  it("builds comparison insights only for finite temperatures", () => {
    expect(getThermalInsights(25).map((item) => item.title)).toEqual([
      "舒適區間",
      "比冰點高 25°C",
      "距離沸點還差 75°C",
    ]);
    expect(getThermalInsights(Number.NaN)).toEqual([]);
  });

  it("returns no conversions for a non-finite value", () => {
    expect(createConversions(getScale("celsius"), Number.NaN)).toEqual([]);
  });

  it.each([-50, 0, 10, 26, 35, 60, 100, 500])(
    "classifies %s°C identically from every scale",
    (celsius) => {
      const expected = getThermalMood(celsius).title;
      for (const item of createConversions(getScale("celsius"), celsius)) {
        const result = createConversions(getScale(item.code), item.result).find(
          ({ code }) => code === "celsius",
        )?.result;
        expect(getThermalMood(result ?? Number.NaN).title).toBe(expected);
      }
    },
  );

  it("removes floating-point noise from converted values", () => {
    const results = createConversions(getScale("fahrenheit"), 212);
    expect(results.map(({ result }) => result)).toEqual([
      100, 212, 373.15, 671.67, 80, 33,
    ]);
  });

  it.each([
    [" 25 ", "25"],
    ["\u22125", "-5"],
    ["２５．５", "25.5"],
    ["1,234.57 °C", "1234.57"],
    ["25℃", "25"],
    ["10²", "10²"],
    // Ambiguous or mismatched text stays invalid instead of being guessed.
    ["1,5", "1,5"],
    ["25 °F", "25 °F"],
  ])("normalizes pasted input %j to %j", (text, expected) => {
    expect(normalizeNumericInput(text, "°C")).toBe(expected);
  });
});
