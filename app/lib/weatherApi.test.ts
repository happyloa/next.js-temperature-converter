import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchAirQuality,
  fetchForecast,
  searchLocation,
  searchLocations,
} from "./weatherApi";

const mockFetch = vi.fn<typeof fetch>();

const response = (data: unknown, ok = true, status = ok ? 200 : 400) =>
  ({
    ok,
    status,
    json: vi.fn().mockResolvedValue(data),
  }) as unknown as Response;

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

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("weather API client", () => {
  it("encodes geocoding searches and returns results", async () => {
    mockFetch.mockResolvedValueOnce(
      response({
        results: [{ name: "New York", latitude: 40.7, longitude: -74 }],
      }),
    );

    const result = await searchLocations("New York", 5);

    expect(result).toHaveLength(1);
    const [requestUrl, options] = mockFetch.mock.calls[0];
    const url = new URL(`${requestUrl}`);
    expect(url.searchParams.get("name")).toBe("New York");
    expect(url.searchParams.get("count")).toBe("5");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports missing locations and geocoding failures", async () => {
    mockFetch.mockResolvedValueOnce(response({ results: [] }));
    await expect(searchLocation("missing")).rejects.toThrow("找不到對應的地點");

    mockFetch.mockResolvedValueOnce(response({}, false));
    await expect(searchLocations("Taipei")).rejects.toThrow(
      "地理定位服務暫時無法使用",
    );
  });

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

  it("reports rate limiting without retrying the provider request", async () => {
    mockFetch.mockResolvedValueOnce(response({}, false, 429));

    await expect(fetchForecast(0, 0, "UTC", 7)).rejects.toThrow(
      "服務請求過於頻繁",
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries one transient server error for idempotent GET requests", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(response({}, false, 503))
      .mockResolvedValueOnce(response(validForecast));

    const request = fetchForecast(25.04, 121.52, "Asia/Taipei", 7);
    await vi.advanceTimersByTimeAsync(300);

    await expect(request).resolves.toEqual(validForecast);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid coordinates before a network request", async () => {
    await expect(fetchForecast(91, 121.52, "Asia/Taipei", 7)).rejects.toThrow(
      "位置資訊無效",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects malformed successful responses", async () => {
    mockFetch.mockResolvedValueOnce(
      response({
        results: [{ name: "Taipei", latitude: "25", longitude: 121.5 }],
      }),
    );
    await expect(searchLocations("Taipei")).rejects.toThrow(
      "地理定位服務回傳了無效資料",
    );

    mockFetch.mockResolvedValueOnce(response({ current: {} }));
    await expect(fetchForecast(0, 0, "UTC", 7)).rejects.toThrow(
      "天氣服務回傳了無效資料",
    );
  });

  it("normalizes network failures and request timeouts", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(searchLocations("Taipei")).rejects.toThrow(
      "地理定位服務暫時無法使用",
    );

    vi.useFakeTimers();
    mockFetch.mockImplementationOnce(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const pendingRequest = searchLocations("Taipei");
    const timeoutExpectation =
      expect(pendingRequest).rejects.toThrow("服務回應逾時");
    await vi.advanceTimersByTimeAsync(10_000);
    await timeoutExpectation;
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

  it("searches known Chinese names in English and localizes the result", async () => {
    mockFetch.mockResolvedValueOnce(
      response({
        results: [
          {
            name: "台北市",
            latitude: 25.05,
            longitude: 121.53,
            country: "台湾",
            country_code: "TW",
            admin1: "臺灣省 or 台灣省",
            admin2: "臺北市",
          },
          {
            name: "Nowhere",
            latitude: 0,
            longitude: 0,
            country: "Fallback",
            country_code: "invalid-code",
          },
        ],
      }),
    );

    const [taipei, unknown] = await searchLocations("臺北");

    const url = new URL(`${mockFetch.mock.calls[0][0]}`);
    expect(url.searchParams.get("name")).toBe("Taipei");
    expect(taipei).toMatchObject({
      country: "台灣",
      admin1: "臺灣省",
      admin2: "臺北市",
    });
    expect(unknown.country).toBe("Fallback");
  });

  it("merges both spellings of a Chinese name and prefers larger places", async () => {
    const place = (id: number, name: string, population?: number) => ({
      id,
      name,
      latitude: id,
      longitude: id,
      population,
    });
    mockFetch.mockImplementation(async (input) => {
      const name = new URL(`${input}`).searchParams.get("name");
      return response({
        results:
          name === "墨爾本"
            ? [place(1, "墨爾本", 84_678), place(3, "墨爾本村")]
            : [place(2, "墨尔本", 5_435_590), place(1, "墨爾本", 84_678)],
      });
    });

    const results = await searchLocations("墨爾本", 5);

    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(results.map(({ id, name }) => [id, name])).toEqual([
      [2, "墨爾本"],
      [1, "墨爾本"],
      [3, "墨爾本村"],
    ]);
    await expect(searchLocation("墨爾本")).resolves.toMatchObject({ id: 2 });
  });

  it("keeps Taiwanese places without population data ahead of namesakes", async () => {
    const place = (id: number, country_code: string, population?: number) => ({
      id,
      name: "寶山",
      latitude: id,
      longitude: id,
      country_code,
      population,
    });
    mockFetch.mockImplementation(async () =>
      response({
        results: [place(1, "CN", 60_000), place(2, "TW"), place(3, "CN")],
      }),
    );

    await expect(searchLocation("寶山")).resolves.toMatchObject({ id: 2 });
  });

  it("keeps the results of one spelling when another request fails", async () => {
    mockFetch.mockImplementation(async (input) => {
      const name = new URL(`${input}`).searchParams.get("name");
      return name === "聖地牙哥"
        ? response({
            results: [{ name: "聖地牙哥", latitude: 32.7, longitude: -117.2 }],
          })
        : response({}, false, 429);
    });

    await expect(searchLocation("聖地牙哥")).resolves.toMatchObject({
      name: "聖地牙哥",
    });

    mockFetch.mockImplementation(async () => response({}, false, 429));
    await expect(searchLocation("聖地牙哥")).rejects.toThrow("頻繁");
  });

  it("skips an invalid location without discarding the others", async () => {
    mockFetch.mockResolvedValueOnce(
      response({
        results: [
          { name: "A", latitude: 1, longitude: 1, timezone: "Not/AZone" },
          { name: "B", latitude: 2, longitude: 2 },
        ],
      }),
    );

    const results = await searchLocations("Test");
    expect(results.map(({ name }) => name)).toEqual(["B"]);
  });
});
