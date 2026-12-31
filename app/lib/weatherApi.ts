import type {
  AirQualityApiResponse,
  ForecastApiResponse,
} from "../types/openMeteo";
import type { ForecastDays } from "../types/weather";
import { isAbortError } from "./async";
import { WeatherApiError, requestJson } from "./openMeteoClient";
import {
  isAirQualityApiResponse,
  isForecastApiResponse,
  isLatitude,
  isLongitude,
  isTimezone,
} from "./openMeteoGuards";

const FORECAST_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
const AIR_QUALITY_ENDPOINT =
  "https://air-quality-api.open-meteo.com/v1/air-quality";

/** 取得目前天氣與指定天數的每日預報。 */
export async function fetchForecast(
  latitude: number,
  longitude: number,
  timezone: string,
  days: ForecastDays,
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
