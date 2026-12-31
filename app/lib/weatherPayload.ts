import type {
  WeatherAirQuality,
  WeatherData,
  WeatherLocationSource,
  WeatherSnapshot,
} from "../types/weather";
import { isDateString, isFiniteNumber, isRecord } from "./guards";
import type {
  AirQualityApiResponse,
  ForecastApiResponse,
  GeoApiLocation,
} from "./weatherApi";

/**
 * 將地理與天氣 API 的原始回應整理成畫面使用的 WeatherData；
 * 空氣品質較晚完成，由呼叫端以 toAirQuality 補上。
 */
export function buildWeatherData(
  location: GeoApiLocation,
  forecast: ForecastApiResponse,
  options: {
    fetchedAt?: string;
    locationSource?: WeatherLocationSource;
  } = {},
): WeatherData {
  const resolvedTimezone = location.timezone ?? forecast.timezone ?? "UTC";

  return {
    // 新加坡等城市國家不重複顯示相同名稱。
    location:
      location.country && location.country !== location.name
        ? `${location.name} · ${location.country}`
        : location.name,
    countryCode: location.country_code,
    administrative: [location.admin1, location.admin2, location.admin3].filter(
      (item): item is string => Boolean(item),
    ),
    coordinates: {
      latitude: location.latitude,
      longitude: location.longitude,
    },
    timezone: resolvedTimezone,
    timezoneAbbreviation: forecast.timezone_abbreviation ?? resolvedTimezone,
    fetchedAt: options.fetchedAt ?? new Date().toISOString(),
    locationSource: options.locationSource ?? "search",
    temperature: forecast.current.temperature_2m,
    temperatureUnit: forecast.current_units?.temperature_2m ?? "°C",
    apparentTemperature: forecast.current.apparent_temperature,
    apparentTemperatureUnit:
      forecast.current_units?.apparent_temperature ?? "°C",
    humidity: forecast.current.relative_humidity_2m,
    humidityUnit: forecast.current_units?.relative_humidity_2m ?? "%",
    windSpeed: forecast.current.wind_speed_10m,
    windSpeedUnit: forecast.current_units?.wind_speed_10m ?? "m/s",
    pressure:
      forecast.current.surface_pressure ??
      forecast.current.pressure_msl ??
      Number.NaN,
    pressureUnit:
      forecast.current_units?.surface_pressure ??
      forecast.current_units?.pressure_msl ??
      "hPa",
    precipitation: forecast.current.precipitation,
    precipitationUnit: forecast.current_units?.precipitation ?? "mm",
    uvIndex: forecast.current.uv_index,
    weatherCode: forecast.current.weather_code,
    isDay: forecast.current.is_day === 1,
    dailyHigh: forecast.daily.temperature_2m_max[0],
    dailyLow: forecast.daily.temperature_2m_min[0],
    dailyTemperatureUnit: forecast.daily_units?.temperature_2m_max ?? "°C",
    airQuality: null,
    utcOffset: formatOffset(forecast.utc_offset_seconds ?? 0),
    dailyForecast: toDailyForecast(forecast),
  };
}

export const toAirQuality = ({
  current,
  current_units: units,
}: AirQualityApiResponse): WeatherAirQuality => ({
  aqi: current.european_aqi,
  pm25: current.pm2_5,
  pm25Unit: units?.pm2_5 ?? "µg/m³",
  pm10: current.pm10,
  pm10Unit: units?.pm10 ?? "µg/m³",
});

export function mergeWeatherForecast(
  current: WeatherData,
  forecast: ForecastApiResponse,
): WeatherData {
  return {
    ...current,
    timezone: forecast.timezone ?? current.timezone,
    timezoneAbbreviation:
      forecast.timezone_abbreviation ?? current.timezoneAbbreviation,
    utcOffset:
      typeof forecast.utc_offset_seconds === "number"
        ? formatOffset(forecast.utc_offset_seconds)
        : current.utcOffset,
    dailyHigh: forecast.daily.temperature_2m_max[0],
    dailyLow: forecast.daily.temperature_2m_min[0],
    dailyTemperatureUnit:
      forecast.daily_units?.temperature_2m_max ?? current.dailyTemperatureUnit,
    dailyForecast: toDailyForecast(forecast),
  };
}

const toDailyForecast = (forecast: ForecastApiResponse) =>
  forecast.daily.time.map((date, index) => ({
    date,
    high: forecast.daily.temperature_2m_max[index],
    low: forecast.daily.temperature_2m_min[index],
  }));

function formatOffset(offsetSeconds: number): string {
  const offsetSign = offsetSeconds >= 0 ? "+" : "-";
  const offsetAbs = Math.abs(offsetSeconds);
  const offsetHours = Math.floor(offsetAbs / 3600);
  const offsetMinutes = Math.floor((offsetAbs % 3600) / 60);
  return `${offsetSign}${String(offsetHours).padStart(2, "0")}:${String(offsetMinutes).padStart(2, "0")}`;
}

const STRING_FIELDS = [
  "location",
  "timezone",
  "timezoneAbbreviation",
  "temperatureUnit",
  "apparentTemperatureUnit",
  "humidityUnit",
  "windSpeedUnit",
  "pressureUnit",
  "precipitationUnit",
  "dailyTemperatureUnit",
] as const satisfies ReadonlyArray<keyof WeatherData>;

const NUMBER_FIELDS = [
  "temperature",
  "apparentTemperature",
  "humidity",
  "windSpeed",
  "precipitation",
  "uvIndex",
  "weatherCode",
] as const satisfies ReadonlyArray<keyof WeatherData>;

/** JSON 會把 NaN 存成 null，因此這些欄位允許 null。 */
const NULLABLE_NUMBER_FIELDS = [
  "pressure",
  "dailyHigh",
  "dailyLow",
] as const satisfies ReadonlyArray<keyof WeatherData>;

const isNullish = (value: unknown): value is null | undefined =>
  value === null || value === undefined;

const isCoordinates = (value: unknown): boolean =>
  isRecord(value) &&
  isFiniteNumber(value.latitude) &&
  isFiniteNumber(value.longitude);

const isDailyForecast = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.date === "string" &&
  isDateString(`${value.date}T00:00:00`) &&
  isFiniteNumber(value.high) &&
  isFiniteNumber(value.low);

const isAirQuality = (value: unknown): boolean =>
  isRecord(value) &&
  isFiniteNumber(value.aqi) &&
  isFiniteNumber(value.pm25) &&
  typeof value.pm25Unit === "string" &&
  isFiniteNumber(value.pm10) &&
  typeof value.pm10Unit === "string";

const isStoredWeatherData = (data: Record<string, unknown>): boolean =>
  STRING_FIELDS.every((field) => typeof data[field] === "string") &&
  NUMBER_FIELDS.every((field) => isFiniteNumber(data[field])) &&
  NULLABLE_NUMBER_FIELDS.every(
    (field) => data[field] === null || isFiniteNumber(data[field]),
  ) &&
  typeof data.isDay === "boolean" &&
  (data.countryCode === undefined || typeof data.countryCode === "string") &&
  (data.coordinates === null || isCoordinates(data.coordinates)) &&
  Array.isArray(data.administrative) &&
  data.administrative.every((item) => typeof item === "string") &&
  Array.isArray(data.dailyForecast) &&
  data.dailyForecast.every(isDailyForecast) &&
  (isNullish(data.airQuality) || isAirQuality(data.airQuality)) &&
  (data.fetchedAt === undefined || isDateString(data.fetchedAt)) &&
  (data.locationSource === undefined ||
    data.locationSource === "search" ||
    data.locationSource === "geolocation") &&
  (isNullish(data.utcOffset) || typeof data.utcOffset === "string");

/**
 * 驗證並解析 localStorage/sessionStorage 中儲存的天氣資料，格式不符時回傳 null。
 */
export function parseWeatherPayload(value: unknown): WeatherSnapshot | null {
  if (
    !isRecord(value) ||
    typeof value.query !== "string" ||
    !isRecord(value.data) ||
    !isStoredWeatherData(value.data)
  ) {
    return null;
  }

  // Older cache records predate fetchedAt. Their legacy localTime is the best
  // available timestamp; without one, mark the record as immediately stale.
  const { localTime, ...stored } = value.data;
  const data = stored as Partial<WeatherData> &
    Pick<WeatherData, "dailyForecast">;
  const legacyFetchedAt = isDateString(localTime)
    ? localTime
    : new Date(0).toISOString();

  return {
    query: value.query,
    forecastDays:
      value.forecastDays === 7 || value.forecastDays === 14
        ? value.forecastDays
        : data.dailyForecast.length > 7
          ? 14
          : 7,
    data: {
      ...data,
      pressure: data.pressure ?? Number.NaN,
      dailyHigh: data.dailyHigh ?? Number.NaN,
      dailyLow: data.dailyLow ?? Number.NaN,
      airQuality: data.airQuality ?? null,
      fetchedAt: data.fetchedAt ?? legacyFetchedAt,
      locationSource:
        data.locationSource === "geolocation" || data.location === "目前位置"
          ? "geolocation"
          : "search",
      utcOffset: data.utcOffset ?? null,
    } as WeatherData,
  };
}
