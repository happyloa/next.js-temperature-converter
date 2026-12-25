/**
 * Open-Meteo API client. This module owns transport concerns and validates
 * external payloads before they reach React state.
 */

import { isAbortError } from "./async";
import { isFiniteNumber, isRecord } from "./guards";
import { getSearchNames, toTraditionalPlaces } from "./placeNames";
import { resolveCityQuery } from "./weather";

export type GeoApiLocation = {
  id?: number;
  name: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  country?: string;
  country_code?: string;
  admin1?: string;
  admin2?: string;
  admin3?: string;
  population?: number;
};

export type ForecastApiResponse = {
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    weather_code: number;
    surface_pressure?: number;
    pressure_msl?: number;
    precipitation: number;
    uv_index: number;
    is_day: number;
  };
  current_units?: {
    temperature_2m?: string;
    apparent_temperature?: string;
    relative_humidity_2m?: string;
    wind_speed_10m?: string;
    surface_pressure?: string;
    pressure_msl?: string;
    precipitation?: string;
    uv_index?: string;
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
  daily_units?: {
    temperature_2m_max?: string;
    temperature_2m_min?: string;
  };
  timezone?: string;
  timezone_abbreviation?: string;
  utc_offset_seconds?: number;
};

export type AirQualityApiResponse = {
  current: {
    european_aqi: number;
    pm2_5: number;
    pm10: number;
    time: string;
  };
  current_units?: {
    european_aqi?: string;
    pm2_5?: string;
    pm10?: string;
  };
};

const API_TIMEOUT_MS = 10_000;
const MAX_GET_ATTEMPTS = 2;
const MIN_MERGED_RESULTS = 5;
const TAIWAN_PLACE_WEIGHT = 200_000;
const RETRY_DELAY_MS = 300;
const GEOCODING_ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
const AIR_QUALITY_ENDPOINT =
  "https://air-quality-api.open-meteo.com/v1/air-quality";

class WeatherApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "WeatherApiError";
  }
}

const isOptionalString = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

const isOptionalNumber = (value: unknown): value is number | undefined =>
  value === undefined || isFiniteNumber(value);

const isLatitude = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= -90 && value <= 90;

const isLongitude = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= -180 && value <= 180;

const isTimezone = (value: unknown): value is string => {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  if (value === "auto") return true;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const isOptionalTimezone = (value: unknown): value is string | undefined =>
  value === undefined || isTimezone(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isNumberArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every(isFiniteNumber);

const hasOptionalStringFields = (value: unknown, fields: string[]): boolean =>
  value === undefined ||
  (isRecord(value) && fields.every((field) => isOptionalString(value[field])));

const isGeoApiLocation = (value: unknown): value is GeoApiLocation => {
  if (!isRecord(value)) return false;
  return (
    typeof value.name === "string" &&
    isLatitude(value.latitude) &&
    isLongitude(value.longitude) &&
    isOptionalNumber(value.id) &&
    isOptionalTimezone(value.timezone) &&
    isOptionalString(value.country) &&
    isOptionalString(value.country_code) &&
    isOptionalString(value.admin1) &&
    isOptionalString(value.admin2) &&
    isOptionalString(value.admin3) &&
    isOptionalNumber(value.population)
  );
};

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

const isForecastApiResponse = (
  value: unknown,
): value is ForecastApiResponse => {
  if (!isRecord(value) || !isRecord(value.current) || !isRecord(value.daily)) {
    return false;
  }

  const { current, daily } = value;
  const times = daily.time;
  const highs = daily.temperature_2m_max;
  const lows = daily.temperature_2m_min;
  const validDaily =
    isStringArray(times) &&
    isNumberArray(highs) &&
    isNumberArray(lows) &&
    times.length > 0 &&
    times.length === highs.length &&
    times.length === lows.length;

  return (
    typeof current.time === "string" &&
    isFiniteNumber(current.temperature_2m) &&
    isFiniteNumber(current.apparent_temperature) &&
    isFiniteNumber(current.relative_humidity_2m) &&
    isFiniteNumber(current.wind_speed_10m) &&
    isFiniteNumber(current.weather_code) &&
    isOptionalNumber(current.surface_pressure) &&
    isOptionalNumber(current.pressure_msl) &&
    isFiniteNumber(current.precipitation) &&
    isFiniteNumber(current.uv_index) &&
    isFiniteNumber(current.is_day) &&
    validDaily &&
    hasOptionalStringFields(value.current_units, [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "wind_speed_10m",
      "surface_pressure",
      "pressure_msl",
      "precipitation",
      "uv_index",
    ]) &&
    hasOptionalStringFields(value.daily_units, [
      "temperature_2m_max",
      "temperature_2m_min",
    ]) &&
    isOptionalTimezone(value.timezone) &&
    isOptionalString(value.timezone_abbreviation) &&
    isOptionalNumber(value.utc_offset_seconds)
  );
};

const isAirQualityApiResponse = (
  value: unknown,
): value is AirQualityApiResponse => {
  if (!isRecord(value) || !isRecord(value.current)) return false;
  return (
    isFiniteNumber(value.current.european_aqi) &&
    isFiniteNumber(value.current.pm2_5) &&
    isFiniteNumber(value.current.pm10) &&
    typeof value.current.time === "string" &&
    hasOptionalStringFields(value.current_units, [
      "european_aqi",
      "pm2_5",
      "pm10",
    ])
  );
};

const getResponseError = (
  response: Response,
  fallbackMessage: string,
): WeatherApiError => {
  if (response.status === 429) {
    return new WeatherApiError("服務請求過於頻繁，請稍後再試。", 429);
  }
  if (response.status >= 500) {
    return new WeatherApiError(
      "天氣服務暫時異常，請稍後再試。",
      response.status,
    );
  }
  return new WeatherApiError(fallbackMessage, response.status);
};

const waitForRetry = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }

    const state: {
      timeout?: ReturnType<typeof globalThis.setTimeout>;
    } = {};
    const onAbort = () => {
      if (state.timeout !== undefined) globalThis.clearTimeout(state.timeout);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    state.timeout = globalThis.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, RETRY_DELAY_MS);
    signal.addEventListener("abort", onAbort, { once: true });
  });

async function requestJson(
  url: URL,
  fallbackMessage: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort(signal?.reason);

  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener("abort", abortFromCaller, { once: true });

  const timeout = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_TIMEOUT_MS);

  try {
    // Every retry shares the same overall timeout.
    for (let attempt = 1; ; attempt += 1) {
      const canRetry = attempt < MAX_GET_ATTEMPTS;
      let response: Response;
      try {
        response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
      } catch (error) {
        // A transport failure before receiving a response can be transient.
        if (canRetry && !controller.signal.aborted && !isAbortError(error)) {
          await waitForRetry(controller.signal);
          continue;
        }
        throw error;
      }

      if (!response.ok) {
        const error = getResponseError(response, fallbackMessage);
        // GET requests are idempotent. Retry one transient server failure,
        // but never retry a rate limit response because the provider decides
        // when it is safe to send the next request.
        if (canRetry && error.status !== undefined && error.status >= 500) {
          await waitForRetry(controller.signal);
          continue;
        }
        throw error;
      }

      try {
        return await response.json();
      } catch {
        throw new WeatherApiError(fallbackMessage);
      }
    }
  } catch (error) {
    // Map every failure to a user-facing error once, in priority order.
    if (signal?.aborted) throw error;
    if (timedOut) {
      throw new WeatherApiError("服務回應逾時，請稍後再試。");
    }
    if (isAbortError(error) || error instanceof WeatherApiError) throw error;
    throw new WeatherApiError(fallbackMessage);
  } finally {
    globalThis.clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromCaller);
  }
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

/** 取得目前天氣與指定天數的每日預報。 */
export async function fetchForecast(
  latitude: number,
  longitude: number,
  timezone: string,
  days: 7 | 14,
  signal?: AbortSignal,
): Promise<ForecastApiResponse> {
  if (
    !isLatitude(latitude) ||
    !isLongitude(longitude) ||
    !isTimezone(timezone)
  ) {
    throw new WeatherApiError("位置資訊無效，請重新選擇地點。");
  }
  if (days !== 7 && days !== 14) {
    throw new WeatherApiError("預報天數無效，請重新選擇。");
  }

  const url = new URL(FORECAST_ENDPOINT);
  url.search = new URLSearchParams({
    latitude: `${latitude}`,
    longitude: `${longitude}`,
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,surface_pressure,pressure_msl,precipitation,uv_index,is_day",
    daily: "temperature_2m_max,temperature_2m_min",
    forecast_days: `${days}`,
    timezone,
  }).toString();

  const data = await requestJson(url, "無法取得天氣資訊，請稍後再試。", signal);
  if (!isForecastApiResponse(data)) {
    throw new WeatherApiError("天氣服務回傳了無效資料，請稍後再試。");
  }
  return data;
}

/** 空氣品質是補充資訊；非取消類錯誤會降級為 null。 */
export async function fetchAirQuality(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<AirQualityApiResponse | null> {
  if (!isLatitude(latitude) || !isLongitude(longitude)) {
    console.error("fetchAirQuality", new WeatherApiError("位置資訊無效。"));
    return null;
  }

  const url = new URL(AIR_QUALITY_ENDPOINT);
  url.search = new URLSearchParams({
    latitude: `${latitude}`,
    longitude: `${longitude}`,
    current: "european_aqi,pm2_5,pm10",
  }).toString();

  try {
    const data = await requestJson(url, "空氣品質服務暫時無法使用。", signal);
    if (!isAirQualityApiResponse(data)) {
      throw new WeatherApiError("空氣品質服務回傳了無效資料。");
    }
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (isAbortError(error)) return null;
    console.error("fetchAirQuality", error);
    return null;
  }
}
