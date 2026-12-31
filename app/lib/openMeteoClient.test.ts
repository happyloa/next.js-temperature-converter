import { describe, expect, it, vi } from "vitest";

import { mockFetch, response, setupMockFetch } from "../test/mockFetch";
import { requestJson } from "./openMeteoClient";

const url = new URL("https://api.open-meteo.com/v1/forecast");

setupMockFetch();

describe("Open-Meteo client", () => {
  it("retries one transient server error for idempotent GET requests", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(response({}, false, 503))
      .mockResolvedValueOnce(response({ ok: true }));

    const request = requestJson(url, "無法取得資料");
    await vi.advanceTimersByTimeAsync(300);

    await expect(request).resolves.toEqual({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("reports rate limiting without retrying the provider request", async () => {
    mockFetch.mockResolvedValueOnce(response({}, false, 429));

    await expect(requestJson(url, "無法取得資料")).rejects.toThrow(
      "服務請求過於頻繁",
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("normalizes network failures and request timeouts", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(requestJson(url, "無法取得資料")).rejects.toThrow(
      "無法取得資料",
    );

    vi.useFakeTimers();
    mockFetch.mockImplementationOnce(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const pendingRequest = requestJson(url, "無法取得資料");
    const timeoutExpectation =
      expect(pendingRequest).rejects.toThrow("服務回應逾時");
    await vi.advanceTimersByTimeAsync(10_000);
    await timeoutExpectation;
  });

  it("retries one network failure but gives up after the second", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(response({ ok: true }));
    const recovered = requestJson(url, "無法取得資料");
    await vi.advanceTimersByTimeAsync(300);
    await expect(recovered).resolves.toEqual({ ok: true });

    mockFetch.mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
    const failed = expect(requestJson(url, "無法取得資料")).rejects.toThrow(
      "無法取得資料",
    );
    await vi.advanceTimersByTimeAsync(300);
    await failed;
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("stops waiting to retry when the caller aborts", async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue(response({}, false, 503));
    const controller = new AbortController();
    const aborted = expect(
      requestJson(url, "無法取得資料", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await aborted;
    await vi.advanceTimersByTimeAsync(1000);

    expect(mockFetch).toHaveBeenCalledOnce();
  });
});
