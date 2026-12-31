"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { FormEvent } from "react";

import {
  getGeolocationErrorMessage,
  requestCurrentPosition,
} from "../lib/geolocation";
import { isAbortError } from "../lib/async";
import { toTraditionalPlaces } from "../lib/placeNames";
import { readWithFallback, writeWithFallback } from "../lib/storage";
import {
  fetchAirQuality,
  fetchForecast,
  searchLocation,
} from "../lib/weatherApi";
import type { GeoApiLocation } from "../lib/weatherApi";
import {
  buildWeatherData,
  mergeWeatherForecast,
  parseWeatherPayload,
  toAirQuality,
} from "../lib/weatherPayload";
import type {
  ForecastDays,
  WeatherData,
  WeatherLocationSource,
  WeatherSnapshot,
} from "../types/weather";
import { useWeatherSuggestions } from "./useWeatherSuggestions";

const WEATHER_STORAGE_KEY = "weather-dashboard-state";
const GENERIC_WEATHER_ERROR = "無法取得天氣資訊，請稍後再試。";
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

/** 錯誤訊息的「重試」需要重做的操作。 */
type FailedAction =
  | { kind: "weather" }
  | { kind: "geolocation" }
  | { kind: "forecast-days"; days: ForecastDays };

const getRequestErrorMessage = (error: unknown): string =>
  error instanceof Error && error.name === "WeatherApiError"
    ? error.message
    : GENERIC_WEATHER_ERROR;

const getCacheRemainingMs = (fetchedAt: string): number => {
  const fetchedAtMs = Date.parse(fetchedAt);
  if (Number.isNaN(fetchedAtMs)) return 0;
  return Math.max(0, WEATHER_CACHE_TTL_MS - (Date.now() - fetchedAtMs));
};

const getStoredLocation = (data: WeatherData): GeoApiLocation | null => {
  if (!data.coordinates) return null;
  return {
    // The cached display name already includes the country, when available.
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

const clearLocalWeatherCache = () => {
  try {
    window.localStorage.removeItem(WEATHER_STORAGE_KEY);
  } catch {
    // A strict privacy mode may disallow access. Never fall back to local
    // storage for a current-location result.
  }
};

export function useWeatherDashboard(defaultQuery: string) {
  const [weatherQuery, setWeatherQuery] = useState(defaultQuery);
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  // 掛載後一定會載入或還原快取，因此預先渲染的內容就顯示載入狀態。
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [forecastDays, setForecastDaysState] = useState<ForecastDays>(7);
  const [geolocating, setGeolocating] = useState(false);
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(false);
  // 記錄已過期的是哪一份資料，換成新資料後就自動不算過期。
  const [expiredFetchedAt, setExpiredFetchedAt] = useState<string | null>(null);
  const [weatherStatus, setWeatherStatus] = useState("");

  const requestControllerRef = useRef<AbortController | null>(null);
  const airQualityControllerRef = useRef<AbortController | null>(null);
  // 預報與空氣品質會各自完成，合併時需以最新結果為基礎。
  const latestWeatherRef = useRef<WeatherSnapshot | null>(null);
  const failedActionRef = useRef<FailedAction>({ kind: "weather" });
  const cacheRefreshTimerRef = useRef<number | null>(null);
  const operationIdRef = useRef(0);
  const lastLocationRef = useRef<GeoApiLocation | null>(null);
  const locationSourceRef = useRef<WeatherLocationSource>("search");
  const {
    suggestions,
    suggestionsLoading,
    suggestionsOpen,
    setSuggestionsOpen,
  } = useWeatherSuggestions(weatherQuery, suggestionsEnabled);

  const persistWeather = useCallback((payload: WeatherSnapshot) => {
    const isCurrentLocation = payload.data.locationSource === "geolocation";
    if (isCurrentLocation) clearLocalWeatherCache();

    const succeededWith = writeWithFallback(
      WEATHER_STORAGE_KEY,
      JSON.stringify(payload),
      isCurrentLocation ? "session" : "local",
      { allowFallback: !isCurrentLocation },
    );
    if (!succeededWith && isCurrentLocation) {
      console.warn("Current location is available only for this view.");
    }
  }, []);

  const commitWeather = useCallback(
    (snapshot: WeatherSnapshot) => {
      latestWeatherRef.current = snapshot;
      setWeatherData(snapshot.data);
      setForecastDaysState(snapshot.forecastDays);
      persistWeather(snapshot);
    },
    [persistWeather],
  );

  const reportFailure = useCallback((message: string, action: FailedAction) => {
    failedActionRef.current = action;
    setWeatherError(message);
  }, []);

  const cancelActiveRequest = useCallback(() => {
    if (cacheRefreshTimerRef.current !== null) {
      window.clearTimeout(cacheRefreshTimerRef.current);
      cacheRefreshTimerRef.current = null;
    }
    operationIdRef.current += 1;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    setWeatherStatus("");
  }, []);

  const beginRequest = useCallback(() => {
    cancelActiveRequest();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    return { controller, operationId: operationIdRef.current };
  }, [cancelActiveRequest]);

  const invalidateActiveOperation = () => {
    cancelActiveRequest();
    setWeatherLoading(false);
    setForecastLoading(false);
    setGeolocating(false);
  };

  const fetchWeather = useCallback(
    async (
      query: string,
      days: ForecastDays,
      providedLocation?: GeoApiLocation,
      locationSource: WeatherLocationSource = "search",
    ) => {
      const trimmed = query.trim();
      if (!trimmed) {
        reportFailure("請輸入地點名稱", { kind: "weather" });
        setWeatherLoading(false);
        return;
      }

      const { controller, operationId } = beginRequest();
      const { signal } = controller;
      const isCurrent = () =>
        operationIdRef.current === operationId && !signal.aborted;
      // 獨立的控制器：切換預報天數或輸入文字不應中斷空氣品質請求。
      const airQualityController = new AbortController();
      let committed = false;

      setWeatherLoading(true);
      setForecastLoading(false);
      setGeolocating(false);
      setWeatherError(null);
      setSuggestionsEnabled(false);
      setSuggestionsOpen(false);
      locationSourceRef.current = locationSource;
      lastLocationRef.current = providedLocation ?? null;

      try {
        // 舊版快取的地名可能是簡體，重新載入時一併轉換。
        const location = providedLocation
          ? (await toTraditionalPlaces([providedLocation]))[0]
          : await searchLocation(trimmed, signal);
        if (!isCurrent()) return;
        // Preserve the resolved city even if its forecast request fails.
        lastLocationRef.current = location;
        const forecastRequest = fetchForecast(
          location.latitude,
          location.longitude,
          location.timezone ?? "auto",
          days,
          signal,
        );
        // Air quality only needs coordinates, so request it alongside the
        // forecast. It is applied only after the forecast succeeds.
        const airQualityRequest = fetchAirQuality(
          location.latitude,
          location.longitude,
          airQualityController.signal,
        );
        // A failed forecast leaves this promise unused.
        airQualityRequest.catch(() => null);
        const forecast = await forecastRequest;

        if (!isCurrent()) return;

        const nextData = buildWeatherData(location, forecast, {
          fetchedAt: new Date().toISOString(),
          locationSource,
        });
        committed = true;
        airQualityControllerRef.current?.abort();
        airQualityControllerRef.current = airQualityController;
        setWeatherQuery(trimmed);
        setWeatherStatus(`${nextData.location} 天氣資料已更新`);
        commitWeather({ query: trimmed, data: nextData, forecastDays: days });

        void airQualityRequest
          .then((airQuality) => {
            const latest = latestWeatherRef.current;
            if (!airQuality || !latest || airQualityController.signal.aborted) {
              return;
            }
            commitWeather({
              ...latest,
              data: { ...latest.data, airQuality: toAirQuality(airQuality) },
            });
          })
          .catch((error) => {
            if (!airQualityController.signal.aborted && !isAbortError(error)) {
              console.error("fetchAirQuality", error);
            }
          });
      } catch (error) {
        if (!isCurrent() || isAbortError(error)) return;
        console.error("fetchWeather", error);
        reportFailure(getRequestErrorMessage(error), { kind: "weather" });
      } finally {
        if (!committed) airQualityController.abort();
        if (isCurrent()) setWeatherLoading(false);
        if (requestControllerRef.current === controller) {
          requestControllerRef.current = null;
        }
      }
    },
    [beginRequest, commitWeather, reportFailure, setSuggestionsOpen],
  );

  useEffect(() => {
    const restored = readWithFallback(
      WEATHER_STORAGE_KEY,
      parseWeatherPayload,
      "session",
    );
    const initialQuery = restored?.data.query ?? defaultQuery;
    const initialDays = restored?.data.forecastDays ?? 7;
    const initialSource = restored?.data.data.locationSource ?? "search";
    const initialLocation = restored
      ? getStoredLocation(restored.data.data)
      : null;
    const refreshDelay = restored
      ? getCacheRemainingMs(restored.data.data.fetchedAt)
      : 0;
    if (restored) {
      startTransition(() => {
        setWeatherQuery(restored.data.query);
        setWeatherData(restored.data.data);
        setForecastDaysState(restored.data.forecastDays);
        if (refreshDelay === 0) {
          setExpiredFetchedAt(restored.data.data.fetchedAt);
        }
        if (refreshDelay > 0) setWeatherLoading(false);
      });
      latestWeatherRef.current = restored.data;
      lastLocationRef.current = initialLocation;
      locationSourceRef.current = initialSource;

      // Migrate legacy current-location records out of localStorage. If
      // sessionStorage is unavailable, discard the old persistent copy rather
      // than retaining a precise location beyond the session.
      if (initialSource === "geolocation" && restored.name === "local") {
        persistWeather(restored.data);
      }
    }

    const initialRequest = window.setTimeout(() => {
      void fetchWeather(
        initialQuery,
        initialDays,
        initialLocation ?? undefined,
        initialSource,
      );
    }, refreshDelay);
    cacheRefreshTimerRef.current = initialRequest;

    return () => {
      window.clearTimeout(initialRequest);
      if (cacheRefreshTimerRef.current === initialRequest) {
        cacheRefreshTimerRef.current = null;
      }
    };
  }, [defaultQuery, fetchWeather, persistWeather]);

  // 資料超過快取時效後標示為過期；不自動重新載入，以免蓋掉使用者的輸入。
  const fetchedAt = weatherData?.fetchedAt;
  const weatherStale =
    fetchedAt !== undefined && fetchedAt === expiredFetchedAt;
  useEffect(() => {
    if (!fetchedAt) return;
    const timer = window.setTimeout(
      () => setExpiredFetchedAt(fetchedAt),
      getCacheRemainingMs(fetchedAt),
    );
    return () => window.clearTimeout(timer);
  }, [fetchedAt]);

  useEffect(
    () => () => {
      operationIdRef.current += 1;
      airQualityControllerRef.current?.abort();
      requestControllerRef.current?.abort();
    },
    [],
  );

  const handleWeatherQueryChange = (value: string) => {
    invalidateActiveOperation();
    locationSourceRef.current = "search";
    lastLocationRef.current = null;
    setWeatherQuery(value);
    setWeatherError(null);
    setSuggestionsEnabled(true);
  };

  const reloadWeather = () => {
    void fetchWeather(
      weatherQuery,
      forecastDays,
      lastLocationRef.current ?? undefined,
      locationSourceRef.current,
    );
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
    void fetchWeather(location.name, forecastDays, location);
  };

  const handleForecastDaysChange = async (days: ForecastDays) => {
    if (days === forecastDays) return;
    const current = latestWeatherRef.current;
    if (!current?.data.coordinates) {
      setForecastDaysState(days);
      return;
    }

    const { controller, operationId } = beginRequest();
    const isCurrent = () =>
      operationIdRef.current === operationId && !controller.signal.aborted;
    setWeatherLoading(false);
    setForecastLoading(true);
    setGeolocating(false);
    setWeatherError(null);

    try {
      const forecast = await fetchForecast(
        current.data.coordinates.latitude,
        current.data.coordinates.longitude,
        current.data.timezone || "auto",
        days,
        controller.signal,
      );
      if (!isCurrent()) return;

      // Air quality may have arrived while this request was pending.
      const latest = latestWeatherRef.current ?? current;
      commitWeather({
        ...latest,
        data: mergeWeatherForecast(latest.data, forecast),
        forecastDays: days,
      });
    } catch (error) {
      if (isCurrent() && !isAbortError(error)) {
        reportFailure("無法更新預報天數，目前仍顯示先前資料。", {
          kind: "forecast-days",
          days,
        });
      }
    } finally {
      if (isCurrent()) {
        setForecastLoading(false);
        if (requestControllerRef.current === controller) {
          requestControllerRef.current = null;
        }
      }
    }
  };

  const handleGeolocate = async () => {
    if (!("geolocation" in navigator)) {
      reportFailure("您的瀏覽器不支援地理位置功能", { kind: "geolocation" });
      return;
    }

    invalidateActiveOperation();
    operationIdRef.current += 1;
    const geolocationOperationId = operationIdRef.current;
    setGeolocating(true);
    setWeatherError(null);
    setSuggestionsEnabled(false);
    setSuggestionsOpen(false);

    try {
      const position = await requestCurrentPosition(navigator.geolocation);
      if (operationIdRef.current !== geolocationOperationId) return;

      const { latitude, longitude } = position.coords;
      const location: GeoApiLocation = {
        name: "目前位置",
        latitude,
        longitude,
      };
      setGeolocating(false);
      setWeatherQuery(location.name);
      void fetchWeather(location.name, forecastDays, location, "geolocation");
    } catch (error) {
      if (operationIdRef.current === geolocationOperationId) {
        reportFailure(getGeolocationErrorMessage(error), {
          kind: "geolocation",
        });
      }
    } finally {
      if (operationIdRef.current === geolocationOperationId) {
        setGeolocating(false);
      }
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
    weatherLoading,
    weatherError,
    weatherStatus,
    forecastLoading,
    retryWeather,
    handleWeatherQueryChange,
    handleWeatherSubmit,
    handleWeatherPreset,
    handleSuggestionSelect,
    handleGeolocate,
    geolocating,
    forecastDays,
    setForecastDays: handleForecastDaysChange,
    suggestions,
    suggestionsLoading,
    suggestionsOpen,
    setSuggestionsOpen,
  };
}
