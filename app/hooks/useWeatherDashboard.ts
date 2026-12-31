"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { FormEvent } from "react";

import { isAbortError } from "../lib/async";
import { searchLocation } from "../lib/geocoding";
import {
  getGeolocationErrorMessage,
  requestCurrentPosition,
} from "../lib/geolocation";
import { WeatherApiError } from "../lib/openMeteoClient";
import { toTraditionalPlaces } from "../lib/placeNames";
import { fetchAirQuality, fetchForecast } from "../lib/weatherApi";
import {
  buildWeatherData,
  mergeWeatherForecast,
  toAirQuality,
} from "../lib/weatherPayload";
import {
  getCacheRemainingMs,
  getStoredLocation,
  restoreWeather,
} from "../lib/weatherStorage";
import type { AirQualityApiResponse, GeoApiLocation } from "../types/openMeteo";
import type { ForecastDays, WeatherLocationSource } from "../types/weather";
import { useLatestOperation } from "./useLatestOperation";
import { useWeatherSnapshot } from "./useWeatherSnapshot";
import { useWeatherSuggestions } from "./useWeatherSuggestions";

const GENERIC_WEATHER_ERROR = "無法取得天氣資訊，請稍後再試。";

/** 進行中的操作；同一時間只會有一個。 */
type Activity = "weather" | "forecast-days" | "geolocation";

/** 錯誤訊息的「重試」需要重做的操作。 */
type FailedAction =
  | { kind: "weather" }
  | { kind: "geolocation" }
  | { kind: "forecast-days"; days: ForecastDays };

/** 查詢的地點；location 為 null 時需以文字搜尋。 */
type WeatherTarget = {
  location: GeoApiLocation | null;
  source: WeatherLocationSource;
};

const SEARCH_TARGET: WeatherTarget = { location: null, source: "search" };

const getRequestErrorMessage = (error: unknown): string =>
  error instanceof WeatherApiError ? error.message : GENERIC_WEATHER_ERROR;

/** 舊版快取的地名可能是簡體，已知地點也一併轉換。 */
const resolveLocation = async (
  query: string,
  location: GeoApiLocation | null,
  signal: AbortSignal,
): Promise<GeoApiLocation> =>
  location
    ? (await toTraditionalPlaces([location]))[0]
    : searchLocation(query, signal);

export function useWeatherDashboard(defaultQuery: string) {
  const [weatherQuery, setWeatherQuery] = useState(defaultQuery);
  // 掛載後一定會載入或還原快取，因此預先渲染的內容就顯示載入狀態。
  const [activity, setActivity] = useState<Activity | null>("weather");
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherStatus, setWeatherStatus] = useState("");
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(false);

  const targetRef = useRef<WeatherTarget>(SEARCH_TARGET);
  const failedActionRef = useRef<FailedAction>({ kind: "weather" });
  const airQualityControllerRef = useRef<AbortController | null>(null);

  const beginOperation = useLatestOperation();
  const {
    weatherData,
    weatherStale,
    forecastDays,
    setForecastDays,
    latestWeatherRef,
    showWeather,
    commitWeather,
  } = useWeatherSnapshot();
  const {
    suggestions,
    suggestionsLoading,
    suggestionsOpen,
    setSuggestionsOpen,
  } = useWeatherSuggestions(weatherQuery, suggestionsEnabled);

  /** 取代進行中的操作並清除先前的訊息；null 表示只取消，不開始新的操作。 */
  const startActivity = useCallback(
    (next: Activity | null): AbortSignal => {
      setActivity(next);
      setWeatherError(null);
      setWeatherStatus("");
      return beginOperation();
    },
    [beginOperation],
  );

  const reportFailure = useCallback((message: string, action: FailedAction) => {
    failedActionRef.current = action;
    setWeatherError(message);
  }, []);

  const closeSuggestions = useCallback(() => {
    setSuggestionsEnabled(false);
    setSuggestionsOpen(false);
  }, [setSuggestionsOpen]);

  const applyAirQuality = useCallback(
    async (
      request: Promise<AirQualityApiResponse | null>,
      signal: AbortSignal,
    ) => {
      try {
        const airQuality = await request;
        const latest = latestWeatherRef.current;
        if (!airQuality || !latest || signal.aborted) return;
        commitWeather({
          ...latest,
          data: { ...latest.data, airQuality: toAirQuality(airQuality) },
        });
      } catch (error) {
        if (!signal.aborted && !isAbortError(error)) {
          console.error("fetchAirQuality", error);
        }
      }
    },
    [commitWeather, latestWeatherRef],
  );

  const fetchWeather = useCallback(
    async (query: string, days: ForecastDays, target = SEARCH_TARGET) => {
      const trimmed = query.trim();
      if (!trimmed) {
        reportFailure("請輸入地點名稱", { kind: "weather" });
        setActivity((current) => (current === "weather" ? null : current));
        return;
      }

      const signal = startActivity("weather");
      // 獨立的控制器：切換預報天數或輸入文字不應中斷空氣品質請求。
      const airQualityController = new AbortController();
      let committed = false;
      closeSuggestions();
      targetRef.current = target;

      try {
        const location = await resolveLocation(
          trimmed,
          target.location,
          signal,
        );
        if (signal.aborted) return;
        // 先記住找到的城市，預報失敗後重試就不必再搜尋一次。
        targetRef.current = { ...target, location };

        const forecastRequest = fetchForecast(
          location.latitude,
          location.longitude,
          location.timezone ?? "auto",
          days,
          signal,
        );
        // 空氣品質只需要座標，因此與預報同時請求，但等預報成功後才套用。
        const airQualityRequest = fetchAirQuality(
          location.latitude,
          location.longitude,
          airQualityController.signal,
        );
        // 預報失敗時不會有人處理這個 Promise，避免產生未處理的錯誤。
        airQualityRequest.catch(() => null);
        const forecast = await forecastRequest;
        if (signal.aborted) return;

        const data = buildWeatherData(location, forecast, {
          locationSource: target.source,
        });
        committed = true;
        airQualityControllerRef.current?.abort();
        airQualityControllerRef.current = airQualityController;
        setWeatherQuery(trimmed);
        setWeatherStatus(`${data.location} 天氣資料已更新`);
        commitWeather({ query: trimmed, data, forecastDays: days });
        void applyAirQuality(airQualityRequest, airQualityController.signal);
      } catch (error) {
        if (signal.aborted || isAbortError(error)) return;
        console.error("fetchWeather", error);
        reportFailure(getRequestErrorMessage(error), { kind: "weather" });
      } finally {
        if (!committed) airQualityController.abort();
        if (!signal.aborted) setActivity(null);
      }
    },
    [
      applyAirQuality,
      closeSuggestions,
      commitWeather,
      reportFailure,
      startActivity,
    ],
  );

  // 還原快取並排定首次載入；使用者在那之前開始其他操作時，排定的載入會取消。
  useEffect(() => {
    const restored = restoreWeather();
    const refreshDelay = restored
      ? getCacheRemainingMs(restored.data.fetchedAt)
      : 0;
    const target: WeatherTarget = restored
      ? {
          location: getStoredLocation(restored.data),
          source: restored.data.locationSource,
        }
      : SEARCH_TARGET;
    if (restored) {
      targetRef.current = target;
      startTransition(() => {
        setWeatherQuery(restored.query);
        showWeather(restored);
        if (refreshDelay > 0) setActivity(null);
      });
    }

    const signal = beginOperation();
    const timer = window.setTimeout(() => {
      void fetchWeather(
        restored?.query ?? defaultQuery,
        restored?.forecastDays ?? 7,
        target,
      );
    }, refreshDelay);
    const cancelInitialRequest = () => window.clearTimeout(timer);
    signal.addEventListener("abort", cancelInitialRequest, { once: true });
    return cancelInitialRequest;
  }, [beginOperation, defaultQuery, fetchWeather, showWeather]);

  useEffect(() => () => airQualityControllerRef.current?.abort(), []);

  const handleWeatherQueryChange = (value: string) => {
    startActivity(null);
    targetRef.current = SEARCH_TARGET;
    setWeatherQuery(value);
    setSuggestionsEnabled(true);
  };

  const reloadWeather = () => {
    void fetchWeather(weatherQuery, forecastDays, targetRef.current);
  };

  const handleWeatherSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    reloadWeather();
  };

  const handleWeatherPreset = (preset: string) => {
    setWeatherQuery(preset);
    void fetchWeather(preset, forecastDays);
  };

  const handleSuggestionSelect = (location: GeoApiLocation) => {
    setWeatherQuery(location.name);
    void fetchWeather(location.name, forecastDays, {
      location,
      source: "search",
    });
  };

  const handleForecastDaysChange = async (days: ForecastDays) => {
    if (days === forecastDays) return;
    const current = latestWeatherRef.current;
    if (!current?.data.coordinates) {
      setForecastDays(days);
      return;
    }

    const signal = startActivity("forecast-days");
    try {
      const forecast = await fetchForecast(
        current.data.coordinates.latitude,
        current.data.coordinates.longitude,
        current.data.timezone || "auto",
        days,
        signal,
      );
      if (signal.aborted) return;

      // 等待期間空氣品質可能已經更新，因此以最新資料合併。
      const latest = latestWeatherRef.current ?? current;
      commitWeather({
        ...latest,
        data: mergeWeatherForecast(latest.data, forecast),
        forecastDays: days,
      });
    } catch (error) {
      if (signal.aborted || isAbortError(error)) return;
      reportFailure("無法更新預報天數，目前仍顯示先前資料。", {
        kind: "forecast-days",
        days,
      });
    } finally {
      if (!signal.aborted) setActivity(null);
    }
  };

  const handleGeolocate = async () => {
    if (!("geolocation" in navigator)) {
      reportFailure("您的瀏覽器不支援地理位置功能", { kind: "geolocation" });
      return;
    }

    const signal = startActivity("geolocation");
    closeSuggestions();
    try {
      const { coords } = await requestCurrentPosition(navigator.geolocation);
      if (signal.aborted) return;

      const location: GeoApiLocation = {
        name: "目前位置",
        latitude: coords.latitude,
        longitude: coords.longitude,
      };
      setWeatherQuery(location.name);
      void fetchWeather(location.name, forecastDays, {
        location,
        source: "geolocation",
      });
    } catch (error) {
      if (signal.aborted) return;
      reportFailure(getGeolocationErrorMessage(error), { kind: "geolocation" });
      setActivity(null);
    }
  };

  const retryWeather = () => {
    const action = failedActionRef.current;
    if (action.kind === "geolocation") void handleGeolocate();
    else if (action.kind === "forecast-days") {
      void handleForecastDaysChange(action.days);
    } else reloadWeather();
  };

  return {
    weatherQuery,
    weatherData,
    weatherStale,
    weatherLoading: activity === "weather",
    weatherError,
    weatherStatus,
    forecastLoading: activity === "forecast-days",
    retryWeather,
    handleWeatherQueryChange,
    handleWeatherSubmit,
    handleWeatherPreset,
    handleSuggestionSelect,
    handleGeolocate,
    geolocating: activity === "geolocation",
    forecastDays,
    setForecastDays: handleForecastDaysChange,
    suggestions,
    suggestionsLoading,
    suggestionsOpen,
    setSuggestionsOpen,
  };
}
