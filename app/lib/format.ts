/**
 * 專案統一的數值格式化工具，確保展示時的一致性。
 */
const numberFormatter = new Intl.NumberFormat("zh-TW", {
  maximumFractionDigits: 2,
  // 四捨五入後為零的負值顯示為 0，而非 -0。
  signDisplay: "negative",
});

export const timeFormatter = new Intl.DateTimeFormat("zh-TW", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/**
 * 將數值轉成輸入框可用的文字，保留實用精度並避免科學記號。
 */
export const toInputString = (value: number): string => {
  if (!Number.isFinite(value)) return "";
  // 只在極接近短小數時才取整，讓 -0.5 等輸入切換溫標再切回時保持原樣。
  const rounded = Number(value.toFixed(7));
  const source = Math.abs(value - rounded) <= 1e-9 ? rounded : value;
  const precise = Number.parseFloat(source.toPrecision(13));
  const nearestInteger = Math.round(precise);
  const stable =
    Math.abs(precise - nearestInteger) <=
    Number.EPSILON * Math.max(1, Math.abs(precise)) * 8
      ? nearestInteger
      : precise;
  const normalized = `${stable}`;
  const match = normalized.match(/^(-?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/i);
  if (!match) return normalized;

  const [, sign, integer, fraction = "", exponentText] = match;
  const digits = `${integer}${fraction}`;
  const decimalIndex = integer.length + Number(exponentText);
  if (decimalIndex <= 0) {
    return `${sign}0.${"0".repeat(-decimalIndex)}${digits}`;
  }
  if (decimalIndex >= digits.length) {
    return `${sign}${digits}${"0".repeat(decimalIndex - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`;
};

/**
 * 受限於滑桿範圍時使用的夾擊函式。
 */
export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const formatTemperature = (value: number): string =>
  numberFormatter.format(value);

export const formatOptionalMetric = (value: number, suffix = ""): string => {
  if (!Number.isFinite(value)) {
    return suffix ? `--${suffix}` : "--";
  }
  return `${formatTemperature(value)}${suffix}`;
};

/** 以指定時區顯示時間點；時間或時區無效時回傳 null。 */
const formatInTimezone = (
  value: string,
  timezone: string,
  options: Intl.DateTimeFormatOptions,
): string | null => {
  try {
    return new Intl.DateTimeFormat("zh-TW", {
      ...options,
      timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return null;
  }
};

export const formatLocalClock = (value: string, timezone: string): string =>
  formatInTimezone(value, timezone, { hour: "2-digit", minute: "2-digit" }) ??
  value;

export const formatLocalWeekday = (
  value: string,
  timezone: string,
): string | null => formatInTimezone(value, timezone, { weekday: "short" });

/** 將 YYYY-MM-DD 解析為本地日期，避免以 UTC 解析造成日期偏移一天。 */
export const parseLocalDate = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const formatUtcOffset = (value: string | null): string => {
  return value ? `UTC${value.trim()}` : "UTC±00:00";
};
