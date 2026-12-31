import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { searchLocation, searchLocations } from "../lib/geocoding";
import { fetchAirQuality, fetchForecast } from "../lib/weatherApi";
import type {
  AirQualityApiResponse,
  ForecastApiResponse,
  GeoApiLocation,
} from "../types/openMeteo";
import { buildWeatherData } from "../lib/weatherPayload";
import { WEATHER_CACHE_TTL_MS } from "../lib/weatherStorage";
import { useWeatherDashboard } from "./useWeatherDashboard";

vi.mock("../lib/weatherApi", () => ({
  fetchAirQuality: vi.fn(),
  fetchForecast: vi.fn(),
}));
vi.mock("../lib/geocoding", () => ({
  searchLocation: vi.fn(),
  searchLocations: vi.fn(),
}));

const taipei: GeoApiLocation = {
  name: "Taipei",
  country: "Taiwan",
  admin1: "Taipei City",
  latitude: 25.04,
  longitude: 121.52,
  timezone: "Asia/Taipei",
};

const tokyo: GeoApiLocation = {
  name: "Tokyo",
  country: "Japan",
  admin1: "Tokyo",
  latitude: 35.68,
  longitude: 139.76,
  timezone: "Asia/Tokyo",
};

const airQuality: AirQualityApiResponse = {
  current: {
    european_aqi: 42,
    pm2_5: 12.5,
    pm10: 24,
    time: "2026-07-10T12:00",
  },
};

const createForecast = (days = 7): ForecastApiResponse => ({
  current: {
    time: "2026-07-10T12:00",
    temperature_2m: 30,
    apparent_temperature: 33,
    relative_humidity_2m: 70,
    wind_speed_10m: 10,
    weather_code: 1,
    surface_pressure: 1005,
    precipitation: 0,
    uv_index: 6,
    is_day: 1,
  },
  current_units: {
    temperature_2m: "°C",
    apparent_temperature: "°C",
    relative_humidity_2m: "%",
    wind_speed_10m: "km/h",
    surface_pressure: "hPa",
    precipitation: "mm",
    uv_index: "",
  },
  daily: {
    time: Array.from(
      { length: days },
      (_, index) => `2026-07-${String(10 + index).padStart(2, "0")}`,
    ),
    temperature_2m_max: Array.from({ length: days }, (_, index) => 32 + index),
    temperature_2m_min: Array.from({ length: days }, (_, index) => 25 + index),
  },
  daily_units: {
    temperature_2m_max: "°C",
    temperature_2m_min: "°C",
  },
  timezone: "Asia/Taipei",
  timezone_abbreviation: "GMT+8",
  utc_offset_seconds: 28800,
});

const mockSearchLocation = vi.mocked(searchLocation);
const mockSearchLocations = vi.mocked(searchLocations);
const mockFetchForecast = vi.mocked(fetchForecast);
const mockFetchAirQuality = vi.mocked(fetchAirQuality);
const originalGeolocation = Object.getOwnPropertyDescriptor(
  navigator,
  "geolocation",
);

beforeEach(() => {
  mockSearchLocation.mockReset().mockResolvedValue(taipei);
  mockSearchLocations.mockReset().mockResolvedValue([tokyo]);
  mockFetchForecast.mockReset().mockResolvedValue(createForecast());
  mockFetchAirQuality.mockReset().mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (originalGeolocation) {
    Object.defineProperty(navigator, "geolocation", originalGeolocation);
  } else {
    Reflect.deleteProperty(navigator, "geolocation");
  }
});

describe("useWeatherDashboard", () => {
  it("loads the default city once on mount", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));

    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Taipei · Taiwan"),
    );

    expect(mockSearchLocation).toHaveBeenCalledTimes(1);
    expect(mockFetchForecast).toHaveBeenCalledTimes(1);
    expect(mockFetchAirQuality).toHaveBeenCalledTimes(1);
  });

  it("uses a fresh cache until its TTL expires, then refreshes it in the background", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));
    const cachedData = buildWeatherData(taipei, createForecast(), {
      fetchedAt: new Date().toISOString(),
    });
    localStorage.setItem(
      "weather-dashboard-state",
      JSON.stringify({ query: "Taipei", data: cachedData, forecastDays: 7 }),
    );
    let resolveForecast: ((value: ForecastApiResponse) => void) | undefined;
    mockFetchForecast.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveForecast = resolve;
        }),
    );

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));

    expect(result.current.weatherData?.location).toBe("Taipei · Taiwan");
    expect(result.current.weatherStale).toBe(false);
    expect(result.current.weatherLoading).toBe(false);
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(WEATHER_CACHE_TTL_MS);
    });

    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).toHaveBeenCalledOnce();
    expect(mockFetchForecast).toHaveBeenCalledWith(
      taipei.latitude,
      taipei.longitude,
      taipei.timezone,
      7,
      expect.any(AbortSignal),
    );
    expect(result.current.weatherStale).toBe(true);

    await act(async () => resolveForecast?.(createForecast()));
    expect(result.current.weatherStale).toBe(false);
    expect(result.current.weatherData?.location).toBe("Taipei · Taiwan");
    expect(result.current.weatherData?.administrative).toEqual(["Taipei City"]);
  });

  it("converts simplified place names from an older cache when refreshing", async () => {
    const cachedData = buildWeatherData(
      { ...taipei, name: "纽约市", country: "美國", admin1: "纽约州" },
      createForecast(),
      { fetchedAt: new Date(0).toISOString() },
    );
    localStorage.setItem(
      "weather-dashboard-state",
      JSON.stringify({ query: "New York", data: cachedData, forecastDays: 7 }),
    );

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));

    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("紐約市 · 美國"),
    );
    expect(result.current.weatherData?.administrative).toEqual(["紐約州"]);
  });

  it("keeps the official spelling of 南庄 when refreshing its cache", async () => {
    const cachedData = buildWeatherData(
      { ...taipei, name: "南庄", country: "台灣", country_code: "TW" },
      createForecast(),
      { fetchedAt: new Date(0).toISOString() },
    );
    localStorage.setItem(
      "weather-dashboard-state",
      JSON.stringify({ query: "南庄", data: cachedData, forecastDays: 7 }),
    );

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));

    await waitFor(() => expect(result.current.weatherStale).toBe(false));
    await waitFor(() => expect(result.current.weatherLoading).toBe(false));
    expect(mockFetchForecast).toHaveBeenCalledOnce();
    expect(result.current.weatherData?.location).toBe("南庄 · 台灣");
  });

  it("retries a failed selected-city forecast at its original coordinates", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));

    act(() => result.current.handleSuggestionSelect(tokyo));
    await waitFor(() => expect(result.current.weatherError).not.toBeNull());
    act(() => result.current.retryWeather());
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );

    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).toHaveBeenLastCalledWith(
      tokyo.latitude,
      tokyo.longitude,
      tokyo.timezone,
      7,
      expect.any(AbortSignal),
    );
  });

  it("reuses a resolved city after a forecast failure but discards it when the query changes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();
    mockSearchLocation.mockResolvedValueOnce(tokyo);
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));

    act(() => result.current.handleWeatherPreset("Tokyo"));
    await waitFor(() => expect(result.current.weatherError).not.toBeNull());
    act(() => result.current.retryWeather());
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );
    expect(mockSearchLocation).toHaveBeenCalledOnce();

    act(() => result.current.handleWeatherQueryChange("Taipei"));
    act(() =>
      result.current.handleWeatherSubmit({ preventDefault: vi.fn() } as never),
    );
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Taipei · Taiwan"),
    );
    expect(mockSearchLocation).toHaveBeenLastCalledWith(
      "Taipei",
      expect.any(AbortSignal),
    );
    expect(mockSearchLocation).toHaveBeenCalledTimes(2);
  });

  it("keeps the selected city when its unchanged query is submitted again", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    act(() => result.current.handleSuggestionSelect(tokyo));
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );
    vi.clearAllMocks();

    act(() =>
      result.current.handleWeatherSubmit({ preventDefault: vi.fn() } as never),
    );
    await waitFor(() => expect(result.current.weatherLoading).toBe(false));

    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(result.current.weatherData?.location).toBe("Tokyo · Japan");
  });

  it("does not fetch an obsolete forecast after geocoding finishes late", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();
    let resolveLocation: (location: GeoApiLocation) => void = () => undefined;
    mockSearchLocation.mockImplementationOnce(
      () => new Promise((resolve) => (resolveLocation = resolve)),
    );
    act(() => result.current.handleWeatherPreset("Tokyo"));
    act(() => result.current.handleWeatherQueryChange("Osaka"));

    await act(async () => resolveLocation(tokyo));

    expect(mockFetchForecast).not.toHaveBeenCalled();
    expect(result.current.weatherQuery).toBe("Osaka");
  });

  it("only searches suggestions while the user is typing", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    act(() => result.current.handleWeatherQueryChange("Tokyo"));

    expect(mockSearchLocations).not.toHaveBeenCalled();
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).not.toHaveBeenCalled();

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    });

    expect(mockSearchLocations).toHaveBeenCalledTimes(1);
    expect(mockSearchLocations).toHaveBeenCalledWith(
      "Tokyo",
      5,
      expect.any(AbortSignal),
    );
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).not.toHaveBeenCalled();
  });

  it("performs one complete request when a city preset is selected", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();
    mockSearchLocation.mockResolvedValue(tokyo);

    act(() => result.current.handleWeatherPreset("Tokyo"));

    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );
    expect(mockSearchLocation).toHaveBeenCalledTimes(1);
    expect(mockFetchForecast).toHaveBeenCalledTimes(1);
    expect(mockFetchAirQuality).toHaveBeenCalledTimes(1);
  });

  it("does not let a completed request overwrite newer input", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    const previousData = result.current.weatherData;
    vi.clearAllMocks();
    mockSearchLocation.mockResolvedValue(tokyo);

    let resolveForecast: ((value: ForecastApiResponse) => void) | undefined;
    mockFetchForecast.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveForecast = resolve;
        }),
    );
    act(() => result.current.handleWeatherPreset("Tokyo"));
    await waitFor(() => expect(mockFetchForecast).toHaveBeenCalledOnce());

    act(() => result.current.handleWeatherQueryChange("Osaka"));
    await act(async () => resolveForecast?.(createForecast()));

    expect(result.current.weatherQuery).toBe("Osaka");
    expect(result.current.weatherData).toEqual(previousData);
    expect(result.current.weatherLoading).toBe(false);
  });

  it("renders forecast before optional air quality finishes", async () => {
    let resolveAirQuality:
      ((value: AirQualityApiResponse | null) => void) | undefined;
    mockFetchAirQuality.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAirQuality = resolve;
        }),
    );

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());

    expect(result.current.weatherLoading).toBe(false);
    expect(result.current.weatherData?.airQuality).toBeNull();

    await act(async () => resolveAirQuality?.(airQuality));
    await waitFor(() =>
      expect(result.current.weatherData?.airQuality?.aqi).toBe(42),
    );
  });

  it("requests air quality in parallel but applies it only after the forecast", async () => {
    let resolveForecast: ((value: ForecastApiResponse) => void) | undefined;
    mockFetchForecast.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveForecast = resolve;
        }),
    );
    mockFetchAirQuality.mockResolvedValueOnce(airQuality);

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(mockFetchAirQuality).toHaveBeenCalledOnce());
    expect(mockFetchAirQuality).toHaveBeenCalledWith(
      taipei.latitude,
      taipei.longitude,
      expect.any(AbortSignal),
    );
    expect(result.current.weatherData).toBeNull();

    await act(async () => resolveForecast?.(createForecast()));
    await waitFor(() =>
      expect(result.current.weatherData?.airQuality?.aqi).toBe(42),
    );
  });

  it("ignores air quality when the forecast fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));
    mockFetchAirQuality.mockResolvedValueOnce(airQuality);

    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherError).not.toBeNull());

    expect(mockFetchAirQuality).toHaveBeenCalledOnce();
    expect(result.current.weatherData).toBeNull();
    expect(result.current.weatherLoading).toBe(false);
  });

  it("updates forecast days without repeating geocoding or air-quality calls", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();
    mockFetchForecast.mockResolvedValue(createForecast(14));
    act(() => result.current.handleWeatherQueryChange("Tokyo"));

    await act(async () => {
      await result.current.setForecastDays(14);
    });

    await waitFor(() => expect(result.current.forecastDays).toBe(14));
    await waitFor(() =>
      expect(result.current.weatherData?.dailyForecast).toHaveLength(14),
    );
    expect(mockFetchForecast).toHaveBeenCalledTimes(1);
    expect(mockFetchForecast).toHaveBeenCalledWith(
      25.04,
      121.52,
      "Asia/Taipei",
      14,
      expect.any(AbortSignal),
    );
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchAirQuality).not.toHaveBeenCalled();
    expect(
      JSON.parse(localStorage.getItem("weather-dashboard-state") ?? "null"),
    ).toMatchObject({
      query: "Taipei",
      forecastDays: 14,
    });
  });

  it("keeps the last successful data when a refresh fails", async () => {
    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    const previousData = result.current.weatherData;
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));

    act(() => result.current.handleWeatherPreset("Tokyo"));

    await waitFor(() =>
      expect(result.current.weatherError).toBe(
        "無法取得天氣資訊，請稍後再試。",
      ),
    );
    expect(result.current.weatherData).toEqual(previousData);
    consoleSpy.mockRestore();
  });

  it("rejects an empty submitted query without making a request", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    act(() => result.current.handleWeatherQueryChange("   "));
    const preventDefault = vi.fn();
    act(() => result.current.handleWeatherSubmit({ preventDefault } as never));

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(result.current.weatherError).toBe("請輸入地點名稱");
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).not.toHaveBeenCalled();
  });

  it("uses a selected suggestion without geocoding it again", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    act(() => result.current.handleSuggestionSelect(tokyo));

    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).toHaveBeenCalledWith(
      tokyo.latitude,
      tokyo.longitude,
      tokyo.timezone,
      7,
      expect.any(AbortSignal),
    );
  });

  it("does not reload an already selected forecast range", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    await act(() => result.current.setForecastDays(7));

    expect(mockFetchForecast).not.toHaveBeenCalled();
    expect(result.current.forecastDays).toBe(7);
  });

  it("keeps existing forecast data when a range update fails", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    const previousForecast = result.current.weatherData?.dailyForecast;
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));

    await act(() => result.current.setForecastDays(14));

    expect(result.current.weatherError).toBe(
      "無法更新預報天數，目前仍顯示先前資料。",
    );
    expect(result.current.weatherData?.dailyForecast).toEqual(previousForecast);
    expect(result.current.forecastDays).toBe(7);
    expect(result.current.forecastLoading).toBe(false);
  });

  it("reports unsupported geolocation without starting a request", async () => {
    Reflect.deleteProperty(navigator, "geolocation");
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    await act(() => result.current.handleGeolocate());

    expect(result.current.weatherError).toBe("您的瀏覽器不支援地理位置功能");
    expect(mockFetchForecast).not.toHaveBeenCalled();
  });

  it("loads weather for the browser's current coordinates", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (resolve: PositionCallback) =>
          resolve({
            coords: { latitude: 24.15, longitude: 120.68 },
          } as GeolocationPosition),
      },
    });
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    await act(() => result.current.handleGeolocate());

    expect(result.current.weatherQuery).toBe("目前位置");
    expect(mockSearchLocation).not.toHaveBeenCalled();
    expect(mockFetchForecast).toHaveBeenCalledWith(
      24.15,
      120.68,
      "auto",
      7,
      expect.any(AbortSignal),
    );
    expect(result.current.geolocating).toBe(false);
  });

  it("keeps current-location weather in session storage and removes it after a city search", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (resolve: PositionCallback) =>
          resolve({
            coords: { latitude: 24.15, longitude: 120.68 },
          } as GeolocationPosition),
      },
    });
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());

    await act(() => result.current.handleGeolocate());
    await waitFor(() => expect(result.current.weatherQuery).toBe("目前位置"));

    await waitFor(() =>
      expect(
        JSON.parse(sessionStorage.getItem("weather-dashboard-state") ?? "null"),
      ).toMatchObject({
        query: "目前位置",
        data: { locationSource: "geolocation" },
      }),
    );
    expect(localStorage.getItem("weather-dashboard-state")).toBeNull();

    mockSearchLocation.mockResolvedValueOnce(tokyo);
    act(() => result.current.handleWeatherPreset("Tokyo"));
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );

    expect(sessionStorage.getItem("weather-dashboard-state")).toBeNull();
    expect(
      JSON.parse(localStorage.getItem("weather-dashboard-state") ?? "null"),
    ).toMatchObject({
      query: "Tokyo",
      data: { locationSource: "search" },
    });
  });

  it("ignores a location result after another city is selected", async () => {
    let resolvePosition: PositionCallback | undefined;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (resolve: PositionCallback) => {
          resolvePosition = resolve;
        },
      },
    });
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    vi.clearAllMocks();

    act(() => void result.current.handleGeolocate());
    await waitFor(() => expect(result.current.geolocating).toBe(true));

    mockSearchLocation.mockResolvedValue(tokyo);
    act(() => result.current.handleWeatherPreset("Tokyo"));
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );

    await act(async () =>
      resolvePosition?.({
        coords: { latitude: 24.15, longitude: 120.68 },
      } as GeolocationPosition),
    );

    expect(result.current.weatherQuery).toBe("Tokyo");
    expect(result.current.weatherData?.location).toBe("Tokyo · Japan");
    expect(mockFetchForecast).not.toHaveBeenCalledWith(
      24.15,
      120.68,
      "auto",
      expect.anything(),
      expect.anything(),
    );
  });

  it.each(["before", "after"] as const)(
    "keeps air quality that arrives %s a pending range change completes",
    async (order) => {
      let resolveAirQuality: (value: AirQualityApiResponse) => void = () =>
        undefined;
      mockFetchAirQuality.mockImplementationOnce(
        () => new Promise((resolve) => (resolveAirQuality = resolve)),
      );
      const { result } = renderHook(() => useWeatherDashboard("Taipei"));
      await waitFor(() => expect(result.current.weatherData).not.toBeNull());
      const airQualitySignal = mockFetchAirQuality.mock.calls[0][2];

      let resolveForecast: (value: ForecastApiResponse) => void = () =>
        undefined;
      mockFetchForecast.mockImplementationOnce(
        () => new Promise((resolve) => (resolveForecast = resolve)),
      );
      act(() => void result.current.setForecastDays(14));
      const settle = [
        async () => resolveAirQuality(airQuality),
        async () => resolveForecast(createForecast(14)),
      ];
      if (order === "after") settle.reverse();
      for (const step of settle) await act(step);

      expect(airQualitySignal?.aborted).toBe(false);
      expect(result.current.weatherData?.airQuality?.aqi).toBe(42);
      expect(result.current.weatherData?.dailyForecast).toHaveLength(14);
      expect(result.current.forecastDays).toBe(14);
      expect(
        JSON.parse(localStorage.getItem("weather-dashboard-state") ?? "null"),
      ).toMatchObject({ forecastDays: 14, data: { airQuality: { aqi: 42 } } });
    },
  );

  it("keeps loading air quality while the user types", async () => {
    let resolveAirQuality: (value: AirQualityApiResponse) => void = () =>
      undefined;
    mockFetchAirQuality.mockImplementationOnce(
      () => new Promise((resolve) => (resolveAirQuality = resolve)),
    );
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());

    act(() => result.current.handleWeatherQueryChange("T"));
    await act(async () => resolveAirQuality(airQuality));

    expect(result.current.weatherData?.airQuality?.aqi).toBe(42);
    expect(result.current.weatherQuery).toBe("T");
  });

  it("discards air quality of the previous city", async () => {
    let resolveAirQuality: (value: AirQualityApiResponse) => void = () =>
      undefined;
    mockFetchAirQuality.mockImplementationOnce(
      () => new Promise((resolve) => (resolveAirQuality = resolve)),
    );
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    act(() => result.current.handleSuggestionSelect(tokyo));
    await waitFor(() =>
      expect(result.current.weatherData?.location).toBe("Tokyo · Japan"),
    );

    await act(async () => resolveAirQuality(airQuality));

    expect(result.current.weatherData?.airQuality).toBeNull();
  });

  it("retries the forecast range that failed", async () => {
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));
    await act(() => result.current.setForecastDays(14));
    expect(result.current.weatherError).not.toBeNull();

    mockFetchForecast.mockResolvedValueOnce(createForecast(14));
    act(() => result.current.retryWeather());

    await waitFor(() => expect(result.current.forecastDays).toBe(14));
    expect(result.current.weatherError).toBeNull();
    expect(mockSearchLocation).toHaveBeenCalledOnce();
  });

  it("requests the position again when retrying a failed geolocation", async () => {
    const getCurrentPosition = vi
      .fn()
      .mockImplementation((_resolve, reject: PositionErrorCallback) =>
        reject({ code: 3 } as GeolocationPositionError),
      );
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await waitFor(() => expect(result.current.weatherData).not.toBeNull());
    await act(() => result.current.handleGeolocate());
    expect(result.current.weatherError).toContain("逾時");

    await act(async () => result.current.retryWeather());

    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(mockFetchForecast).toHaveBeenCalledOnce();
  });

  it("marks data as stale only once the cache lifetime has passed", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useWeatherDashboard("Taipei"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.weatherData).not.toBeNull();
    expect(result.current.weatherStatus).toContain("已更新");

    mockFetchForecast.mockRejectedValueOnce(new Error("offline"));
    act(() => result.current.handleWeatherPreset("Tokyo"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.weatherError).not.toBeNull();
    expect(result.current.weatherStale).toBe(false);
    expect(result.current.weatherStatus).toBe("");

    await act(() => vi.advanceTimersByTimeAsync(WEATHER_CACHE_TTL_MS));
    expect(result.current.weatherStale).toBe(true);
  });
});
