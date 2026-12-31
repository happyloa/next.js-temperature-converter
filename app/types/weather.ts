/**
 * 空氣品質的補充資訊。
 */
export type WeatherAirQuality = {
  aqi: number;
  pm25: number;
  pm25Unit: string;
  pm10: number;
  pm10Unit: string;
};

export type WeatherLocationSource = "search" | "geolocation";

export type ForecastDays = 7 | 14;

/**
 * 單日預報資料。
 */
export type DailyForecast = {
  date: string;
  high: number;
  low: number;
};

/**
 * 整合 Open-Meteo 預報、地理與空氣品質資料後的儀表板資料結構。
 */
export type WeatherData = {
  location: string;
  /** 從快取重新載入時，仍需依國別判斷地名的正確寫法。 */
  countryCode?: string;
  administrative: string[];
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string;
  timezoneAbbreviation: string;
  /** ISO timestamp for when this client successfully received the forecast. */
  fetchedAt: string;
  /** Controls storage scope for the last viewed location. */
  locationSource: WeatherLocationSource;
  temperature: number;
  temperatureUnit: string;
  apparentTemperature: number;
  apparentTemperatureUnit: string;
  humidity: number;
  humidityUnit: string;
  windSpeed: number;
  windSpeedUnit: string;
  pressure: number;
  pressureUnit: string;
  precipitation: number;
  precipitationUnit: string;
  uvIndex: number;
  weatherCode: number;
  isDay: boolean;
  dailyHigh: number;
  dailyLow: number;
  dailyTemperatureUnit: string;
  airQuality: WeatherAirQuality | null;
  utcOffset: string | null;
  dailyForecast: DailyForecast[];
};

/** 儀表板保存於 storage 的完整狀態。 */
export type WeatherSnapshot = {
  query: string;
  data: WeatherData;
  forecastDays: ForecastDays;
};
