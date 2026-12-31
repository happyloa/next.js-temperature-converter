"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getCacheRemainingMs, persistWeather } from "../lib/weatherStorage";
import type {
  ForecastDays,
  WeatherData,
  WeatherSnapshot,
} from "../types/weather";

/** 管理目前顯示的天氣資料、保存與過期狀態。 */
export function useWeatherSnapshot() {
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [forecastDays, setForecastDays] = useState<ForecastDays>(7);
  // 記錄已過期的是哪一份資料，換成新資料後就自動不算過期。
  const [expiredFetchedAt, setExpiredFetchedAt] = useState<string | null>(null);
  // 預報與空氣品質會各自完成，合併時需以最新結果為基礎。
  const latestWeatherRef = useRef<WeatherSnapshot | null>(null);

  const showWeather = useCallback((snapshot: WeatherSnapshot) => {
    const { fetchedAt } = snapshot.data;
    latestWeatherRef.current = snapshot;
    setWeatherData(snapshot.data);
    setForecastDays(snapshot.forecastDays);
    if (getCacheRemainingMs(fetchedAt) === 0) setExpiredFetchedAt(fetchedAt);
  }, []);

  const commitWeather = useCallback(
    (snapshot: WeatherSnapshot) => {
      showWeather(snapshot);
      persistWeather(snapshot);
    },
    [showWeather],
  );

  // 資料超過快取時效後標示為過期；不自動重新載入，以免蓋掉使用者的輸入。
  const fetchedAt = weatherData?.fetchedAt;
  useEffect(() => {
    if (!fetchedAt) return;
    const timer = window.setTimeout(
      () => setExpiredFetchedAt(fetchedAt),
      getCacheRemainingMs(fetchedAt),
    );
    return () => window.clearTimeout(timer);
  }, [fetchedAt]);

  return {
    weatherData,
    weatherStale: fetchedAt !== undefined && fetchedAt === expiredFetchedAt,
    forecastDays,
    setForecastDays,
    latestWeatherRef,
    showWeather,
    commitWeather,
  };
}
