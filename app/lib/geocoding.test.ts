import { describe, expect, it } from "vitest";

import { mockFetch, response, setupMockFetch } from "../test/mockFetch";
import { searchLocation, searchLocations } from "./geocoding";

setupMockFetch();

describe("geocoding", () => {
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

  it("rejects a response without any valid location", async () => {
    mockFetch.mockResolvedValueOnce(
      response({
        results: [{ name: "Taipei", latitude: "25", longitude: 121.5 }],
      }),
    );
    await expect(searchLocations("Taipei")).rejects.toThrow(
      "地理定位服務回傳了無效資料",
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
