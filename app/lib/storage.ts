type StorageName = "local" | "session";

type NamedStorage = { name: StorageName; storage: Storage };

type StorageWriteOptions = {
  /**
   * When false, never fall back to the other storage area. This is useful for
   * short-lived or privacy-sensitive data such as the browser's current
   * location.
   */
  allowFallback?: boolean;
};

const getStorage = (name: StorageName): NamedStorage | null => {
  try {
    return {
      name,
      storage: name === "local" ? window.localStorage : window.sessionStorage,
    };
  } catch {
    return null;
  }
};

/** 取得可用的 storage，偏好的排在最前面。 */
const getStorages = (preferred: StorageName): NamedStorage[] =>
  [
    getStorage(preferred),
    getStorage(preferred === "local" ? "session" : "local"),
  ].filter((item) => item !== null);

const isQuotaExceededError = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED");

/**
 * 依序嘗試 localStorage/sessionStorage 讀取並解析資料，回傳第一筆成功結果。
 */
export function readWithFallback<T>(
  key: string,
  parse: (raw: unknown) => T | null,
  preferred: StorageName = "local",
): { name: StorageName; data: T } | null {
  if (typeof window === "undefined") return null;

  for (const { name, storage } of getStorages(preferred)) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;

      const data = parse(JSON.parse(raw) as unknown);
      if (data !== null) {
        return { name, data };
      }
    } catch (error) {
      console.error(`Failed to restore ${key}`, error);
    }
  }

  return null;
}

/**
 * 依優先順序寫入 storage，遇到容量不足時自動改用下一個 storage。
 */
export function writeWithFallback(
  key: string,
  payload: string | null,
  preferred: StorageName,
  options: StorageWriteOptions = {},
): StorageName | null {
  if (typeof window === "undefined") return null;

  const storages = getStorages(preferred).filter(
    (item) => options.allowFallback !== false || item.name === preferred,
  );

  if (payload === null) {
    let succeededWith: StorageName | null = null;
    for (const { name, storage } of storages) {
      try {
        storage.removeItem(key);
        succeededWith ??= name;
      } catch (error) {
        console.error(`Failed to clear ${key} from ${name}Storage`, error);
      }
    }
    return succeededWith;
  }

  for (const { name, storage } of storages) {
    try {
      storage.setItem(key, payload);

      for (const alternative of storages) {
        if (alternative.name === name) continue;
        try {
          alternative.storage.removeItem(key);
        } catch {
          // The successful storage remains authoritative even if cleanup fails.
        }
      }
      return name;
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        console.error(`Failed to persist ${key} in ${name}Storage`, error);
      }
    }
  }

  return null;
}
