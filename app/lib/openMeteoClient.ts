import { isAbortError } from "./async";

/** Open-Meteo 的傳輸層：逾時、重試，以及將失敗轉為使用者看得懂的錯誤。 */

const API_TIMEOUT_MS = 10_000;
const MAX_GET_ATTEMPTS = 2;
const RETRY_DELAY_MS = 300;

/** 訊息可直接顯示給使用者的錯誤。 */
export class WeatherApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "WeatherApiError";
  }
}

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

/** 5xx 與未收到回應的網路錯誤多半是暫時的；429 則不重試，由服務端決定何時恢復。 */
const isTransientError = (error: unknown): boolean =>
  error instanceof WeatherApiError
    ? error.status !== undefined && error.status >= 500
    : !isAbortError(error);

const waitForRetry = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }

    const onAbort = () => {
      globalThis.clearTimeout(timeout);
      reject(signal.reason);
    };
    const timeout = globalThis.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, RETRY_DELAY_MS);
    signal.addEventListener("abort", onAbort, { once: true });
  });

async function fetchJson(
  url: URL,
  fallbackMessage: string,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw getResponseError(response, fallbackMessage);

  try {
    return await response.json();
  } catch {
    throw new WeatherApiError(fallbackMessage);
  }
}

async function fetchJsonWithRetry(
  url: URL,
  fallbackMessage: string,
  signal: AbortSignal,
): Promise<unknown> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetchJson(url, fallbackMessage, signal);
    } catch (error) {
      if (attempt >= MAX_GET_ATTEMPTS || !isTransientError(error)) throw error;
      await waitForRetry(signal);
    }
  }
}

/** 送出 GET 請求並解析 JSON；所有重試共用同一個逾時。 */
export async function requestJson(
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
    return await fetchJsonWithRetry(url, fallbackMessage, controller.signal);
  } catch (error) {
    // 依優先順序將失敗統一轉為顯示給使用者的錯誤。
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
