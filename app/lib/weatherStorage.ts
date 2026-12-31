import type { GeoApiLocation } from "../types/openMeteo";
import type { WeatherData, WeatherSnapshot } from "../types/weather";
import { readWithFallback, writeWithFallback } from "./storage";
import { parseWeatherPayload } from "./weatherPayload";

const WEATHER_STORAGE_KEY = "weather-dashboard-state";

export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

/** 資料距離過期還有多久；已過期時為 0。 */
export const getCacheRemainingMs = (fetchedAt: string): number => {
  const fetchedAtMs = Date.parse(fetchedAt);
  if (Number.isNaN(fetchedAtMs)) return 0;
  return Math.max(0, WEATHER_CACHE_TTL_MS - (Date.now() - fetchedAtMs));
};

const clearLocalWeatherCache = () => {
  try {
    window.localStorage.removeItem(WEATHER_STORAGE_KEY);
  } catch {
    // 嚴格的隱私模式可能禁止存取；定位結果無論如何都不寫入 localStorage。
  }
};

/** 保存天氣資料。使用者的所在位置只留在這次瀏覽階段，不長期保存。 */
export const persistWeather = (snapshot: WeatherSnapshot) => {
  const isCurrentLocation = snapshot.data.locationSource === "geolocation";
  if (isCurrentLocation) clearLocalWeatherCache();

  const succeededWith = writeWithFallback(
    WEATHER_STORAGE_KEY,
    JSON.stringify(snapshot),
    isCurrentLocation ? "session" : "local",
    { allowFallback: !isCurrentLocation },
  );
  if (!succeededWith && isCurrentLocation) {
    console.warn("Current location is available only for this view.");
  }
};

export const restoreWeather = (): WeatherSnapshot | null => {
  const restored = readWithFallback(
    WEATHER_STORAGE_KEY,
    parseWeatherPayload,
    "session",
  );
  if (!restored) return null;

  // 舊版曾把定位結果存進 localStorage，這裡將它移出；sessionStorage 無法使用時
  // 直接捨棄，不讓精確位置保存得比瀏覽階段更久。
  if (
    restored.data.data.locationSource === "geolocation" &&
    restored.name === "local"
  ) {
    persistWeather(restored.data);
  }
  return restored.data;
};

/** 由快取還原地點，重新整理時不必再搜尋一次。 */
export const getStoredLocation = (data: WeatherData): GeoApiLocation | null => {
  if (!data.coordinates) return null;
  return {
    // 快取的顯示名稱已包含國名。
    name: data.location,
    country_code: data.countryCode,
    latitude: data.coordinates.latitude,
    longitude: data.coordinates.longitude,
    timezone: data.timezone,
    admin1: data.administrative[0],
    admin2: data.administrative[1],
    admin3: data.administrative[2],
  };
};
