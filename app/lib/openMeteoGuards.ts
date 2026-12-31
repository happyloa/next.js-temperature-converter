import type {
  AirQualityApiResponse,
  ForecastApiResponse,
  GeoApiLocation,
} from "../types/openMeteo";
import { isFiniteNumber, isRecord } from "./guards";

/** 驗證 Open-Meteo 的請求參數與回應，避免無效資料進入畫面。 */

const isOptionalString = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

const isOptionalNumber = (value: unknown): value is number | undefined =>
  value === undefined || isFiniteNumber(value);

export const isLatitude = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= -90 && value <= 90;

export const isLongitude = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= -180 && value <= 180;

export const isTimezone = (value: unknown): value is string => {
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

export const isGeoApiLocation = (value: unknown): value is GeoApiLocation => {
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

export const isForecastApiResponse = (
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

export const isAirQualityApiResponse = (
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
