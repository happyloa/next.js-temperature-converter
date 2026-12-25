import { afterEach, describe, expect, it, vi } from "vitest";

import { toSimplified, toTraditional } from "./chineseCharacters";
import { getSearchNames, toTraditionalPlaces } from "./placeNames";

afterEach(() => {
  vi.doUnmock("./chineseCharacters");
  vi.resetModules();
  vi.restoreAllMocks();
});

describe("place name conversion", () => {
  it.each([
    ["纽约州", "紐約州"],
    ["洛杉矶", "洛杉磯"],
    ["马德里自治区", "馬德里自治區"],
    ["里约热内卢", "里約熱內盧"],
    ["皇后镇", "皇后鎮"],
    ["塔什干", "塔什干"],
    ["岳阳市", "岳陽市"],
    ["咸阳", "咸陽"],
    ["新余市", "新余市"],
    ["余姚", "餘姚"],
    ["沈阳", "瀋陽"],
    ["冲绳", "沖繩"],
    ["悉尼", "雪梨"],
    ["斗六市", "斗六市"],
    ["朴子市", "朴子市"],
    ["东涌", "東涌"],
    ["钟楼区", "鐘樓區"],
    ["采石矶", "采石磯"],
    ["Île-de-France", "Île-de-France"],
  ])("converts %s to %s and keeps it stable", (source, expected) => {
    expect(toTraditional(source)).toBe(expected);
    expect(toTraditional(expected)).toBe(expected);
  });

  it("keeps the Taiwanese country names provided by the browser", () => {
    const names = new Intl.DisplayNames(["zh-TW"], { type: "region" });
    for (const code of ["TW", "AU", "IT", "SA", "NZ", "CI", "UZ", "MO"]) {
      const name = names.of(code) ?? "";
      expect(toTraditional(name)).toBe(name);
    }
  });

  it.each([
    ["洛杉磯", "洛杉矶"],
    ["臺灣", "台湾"],
    ["瀋陽", "沈阳"],
    ["馬德里", "马德里"],
  ])("converts %s back to %s", (source, expected) => {
    expect(toSimplified(source)).toBe(expected);
  });

  it("adds the simplified and full city spellings for Chinese queries", async () => {
    await expect(getSearchNames("墨爾本")).resolves.toEqual([
      "墨爾本",
      "墨尔本",
      "墨爾本市",
      "墨尔本市",
    ]);
    await expect(getSearchNames("長沙市")).resolves.toEqual([
      "長沙市",
      "长沙市",
    ]);
    await expect(getSearchNames("巴黎")).resolves.toEqual(["巴黎", "巴黎市"]);
    await expect(getSearchNames("Melbourne")).resolves.toEqual(["Melbourne"]);
  });

  it("converts every displayed field and drops the invalid region", async () => {
    await expect(
      toTraditionalPlaces([
        { name: "新北市", admin1: "中国台北", admin2: "新北市" },
        { name: "多伦多", country: "加拿大", admin1: "安大略" },
      ]),
    ).resolves.toMatchObject([
      { name: "新北市", admin1: undefined, admin2: "新北市" },
      { name: "多倫多", country: "加拿大", admin1: "安大略" },
    ]);
  });

  it("keeps the official spelling of 南庄 in Taiwan only", async () => {
    await expect(
      toTraditionalPlaces([
        { name: "南庄", country_code: "TW" },
        { name: "石家庄", country_code: "CN" },
      ]),
    ).resolves.toMatchObject([{ name: "南庄" }, { name: "石家莊" }]);
  });

  it("queries the full city name for names ending in 州 or 島", async () => {
    await expect(getSearchNames("徐州")).resolves.toContain("徐州市");
    await expect(getSearchNames("青島")).resolves.toContain("青岛市");
  });

  it("falls back to the original names when the dictionary cannot load", async () => {
    vi.resetModules();
    vi.doMock("./chineseCharacters", () => {
      throw new Error("chunk failed");
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const placeNames = await import("./placeNames");
    const places = [{ name: "纽约" }];

    await expect(placeNames.toTraditionalPlaces(places)).resolves.toBe(places);
    await expect(placeNames.getSearchNames("紐約")).resolves.toEqual([
      "紐約",
      "紐約市",
    ]);
  });
});
