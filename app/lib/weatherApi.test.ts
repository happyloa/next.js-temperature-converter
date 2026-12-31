import { describe, expect, it, vi } from "vitest";

import { mockFetch, response, setupMockFetch } from "../test/mockFetch";
import { fetchAirQuality, fetchForecast } from "./weatherApi";

const validForecast = {
  current: {
    time: "2026-07-12T00:00",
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
  daily: {
    time: ["2026-07-12"],
    temperature_2m_max: [32],
    temperature_2m_min: [25],
  },
};

setupMockFetch();

describe("weather API", () => {
  it("requests the selected forecast range", async () => {
    mockFetch.mockResolvedValueOnce(response(validForecast));

    await fetchForecast(25.04, 121.52, "Asia/Taipei", 14);

    const url = new URL(`${mockFetch.mock.calls[0][0]}`);
    expect(url.searchParams.get("forecast_days")).toBe("14");
    expect(url.searchParams.get("timezone")).toBe("Asia/Taipei");
    expect(url.searchParams.get("current")).toContain("uv_index");
  });

  it("throws when the forecast endpoint fails", async () => {
    mockFetch.mockResolvedValueOnce(response({}, false));
    await expect(fetchForecast(0, 0, "UTC", 7)).rejects.toThrow(
      "無法取得天氣資訊",
    );
  });

  it("rejects invalid coordinates before a network request", async () => {
    await expect(fetchForecast(91, 121.52, "Asia/Taipei", 7)).rejects.toThrow(
      "位置資訊無效",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects a malformed forecast", async () => {
    mockFetch.mockResolvedValueOnce(response({ current: {} }));
    await expect(fetchForecast(0, 0, "UTC", 7)).rejects.toThrow(
      "天氣服務回傳了無效資料",
    );
  });

  it("treats air quality as optional and only logs non-abort errors", async () => {
    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mockFetch.mockRejectedValueOnce(new Error("offline"));
    await expect(fetchAirQuality(0, 0)).resolves.toBeNull();
    expect(consoleSpy).toHaveBeenCalledOnce();

    consoleSpy.mockClear();
    mockFetch.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(fetchAirQuality(0, 0)).resolves.toBeNull();
    expect(consoleSpy).not.toHaveBeenCalled();

    const controller = new AbortController();
    controller.abort();
    mockFetch.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(fetchAirQuality(0, 0, controller.signal)).rejects.toThrow(
      "aborted",
    );
  });
});
