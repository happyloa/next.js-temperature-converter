import { afterEach, describe, expect, it, vi } from "vitest";

import type { WeatherSnapshot } from "../types/weather";
import { buildWeatherData } from "./weatherPayload";
import {
  WEATHER_CACHE_TTL_MS,
  getCacheRemainingMs,
  persistWeather,
  restoreWeather,
} from "./weatherStorage";

const STORAGE_KEY = "weather-dashboard-state";

const createSnapshot = (
  locationSource: "search" | "geolocation",
): WeatherSnapshot => ({
  query: "Taipei",
  forecastDays: 7,
  data: buildWeatherData(
    {
      name: "Taipei",
      latitude: 25.04,
      longitude: 121.52,
      timezone: "Asia/Taipei",
    },
    {
      current: {
        time: "2026-07-10T12:00",
        temperature_2m: 31,
        apparent_temperature: 35,
        relative_humidity_2m: 68,
        wind_speed_10m: 12,
        weather_code: 2,
        surface_pressure: 1003,
        precipitation: 0,
        uv_index: 7,
        is_day: 1,
      },
      daily: {
        time: ["2026-07-10"],
        temperature_2m_max: [34],
        temperature_2m_min: [27],
      },
    },
    { locationSource },
  ),
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("weather storage", () => {
  it("restores the snapshot it persisted", () => {
    const snapshot = createSnapshot("search");
    persistWeather(snapshot);

    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(restoreWeather()).toEqual(snapshot);
  });

  it("moves a current location left in localStorage to sessionStorage", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(createSnapshot("geolocation")),
    );

    expect(restoreWeather()?.data.locationSource).toBe("geolocation");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it("discards a current location when sessionStorage is unavailable", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(createSnapshot("geolocation")),
    );
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Denied", "SecurityError");
    });

    expect(restoreWeather()?.data.locationSource).toBe("geolocation");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("measures the remaining cache lifetime", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));

    expect(getCacheRemainingMs("2026-07-10T12:00:00.000Z")).toBe(
      WEATHER_CACHE_TTL_MS,
    );
    expect(getCacheRemainingMs("2026-07-10T11:00:00.000Z")).toBe(0);
    expect(getCacheRemainingMs("not-a-date")).toBe(0);
  });
});
