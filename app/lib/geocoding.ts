import type { GeoApiLocation } from "../types/openMeteo";
import { isRecord } from "./guards";
import { WeatherApiError, requestJson } from "./openMeteoClient";
import { isGeoApiLocation } from "./openMeteoGuards";
import { getSearchNames, toTraditionalPlaces } from "./placeNames";
import { resolveCityQuery } from "./weather";

const GEOCODING_ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search";
const MIN_MERGED_RESULTS = 5;
const TAIWAN_PLACE_WEIGHT = 200_000;

const regionNames = new Intl.DisplayNames(["zh-TW"], {
  type: "region",
  style: "short",
  fallback: "none",
});

const getCountryName = (code: string | undefined): string | undefined => {
  if (!code) return undefined;
  try {
    return regionNames.of(code);
  } catch {
    return undefined;
  }
};

/** 部分行政區會回傳「臺灣省 or 台灣省」這類並列名稱，只保留第一個。 */
const getPrimaryName = (name: string | undefined): string | undefined =>
  name?.split(" or ")[0];

/** 國名改用瀏覽器內建的台灣用語，例如義大利、澳洲。 */
const localizeLocation = (location: GeoApiLocation): GeoApiLocation => ({
  ...location,
  country: getCountryName(location.country_code) ?? location.country,
  admin1: getPrimaryName(location.admin1),
  admin2: getPrimaryName(location.admin2),
  admin3: getPrimaryName(location.admin3),
});

/** 台灣鄉鎮多半沒有人口資料，給予基本權重以免排在國外的同名地點之後。 */
const getPlaceWeight = ({ country_code, population = 0 }: GeoApiLocation) =>
  country_code === "TW"
    ? Math.max(population, TAIWAN_PLACE_WEIGHT)
    : population;

async function requestLocations(
  name: string,
  count: number,
  signal?: AbortSignal,
): Promise<GeoApiLocation[]> {
  const url = new URL(GEOCODING_ENDPOINT);
  url.search = new URLSearchParams({
    name,
    count: `${count}`,
    language: "zh",
    format: "json",
  }).toString();

  const data = await requestJson(
    url,
    "地理定位服務暫時無法使用，請稍後再試。",
    signal,
  );
  if (!isRecord(data) || data.results === undefined) return [];
  // 略過個別無效的項目，例如舊瀏覽器不認得的新時區，不讓整次搜尋失敗。
  const items = Array.isArray(data.results) ? data.results : [data.results];
  const locations = items.filter(isGeoApiLocation);
  if (items.length && !locations.length) {
    throw new WeatherApiError("地理定位服務回傳了無效資料，請稍後再試。");
  }
  return locations.map(localizeLocation);
}

/** 搜尋第一個符合的地點。 */
export async function searchLocation(
  query: string,
  signal?: AbortSignal,
): Promise<GeoApiLocation> {
  const results = await searchLocations(query, 1, signal);
  if (!results.length) {
    throw new WeatherApiError("找不到對應的地點，請嘗試輸入更完整的名稱。");
  }
  return results[0];
}

export async function searchLocations(
  query: string,
  count = 5,
  signal?: AbortSignal,
): Promise<GeoApiLocation[]> {
  const normalizedQuery = query.trim().slice(0, 100);
  if (!normalizedQuery) return [];

  const limit = Math.min(Math.max(Math.trunc(count), 1), 10);
  const names = await getSearchNames(resolveCityQuery(normalizedQuery));
  if (names.length === 1) {
    return toTraditionalPlaces(await requestLocations(names[0], limit, signal));
  }

  // 「墨爾本」只會找到佛羅里達州的同名小鎮，「墨尔本」才是澳洲的城市，
  // 因此合併各種寫法的結果，並以規模較大的地點優先。
  const responses = await Promise.allSettled(
    names.map((name) =>
      requestLocations(name, Math.max(limit, MIN_MERGED_RESULTS), signal),
    ),
  );
  signal?.throwIfAborted();
  const results = responses.flatMap((response) =>
    response.status === "fulfilled" ? response.value : [],
  );
  const failure = responses.find((response) => response.status === "rejected");
  if (!results.length && failure) throw failure.reason;

  const uniqueLocations = new Map(
    results.map((location) => [
      location.id ?? `${location.latitude},${location.longitude}`,
      location,
    ]),
  );
  return toTraditionalPlaces(
    [...uniqueLocations.values()]
      .sort((a, b) => getPlaceWeight(b) - getPlaceWeight(a))
      .slice(0, limit),
  );
}
