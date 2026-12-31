import { afterEach, beforeEach, vi } from "vitest";

export const mockFetch = vi.fn<typeof fetch>();

export const response = (data: unknown, ok = true, status = ok ? 200 : 400) =>
  ({
    ok,
    status,
    json: vi.fn().mockResolvedValue(data),
  }) as unknown as Response;

/** 在每個測試中以 mockFetch 取代 fetch，結束後還原。 */
export const setupMockFetch = () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
};
