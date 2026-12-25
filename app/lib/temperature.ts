import type {
  TemperatureConversion,
  TemperaturePreset,
  TemperatureRangeMode,
  TemperatureRangeOption,
  TemperatureScale,
  TemperatureScaleCode,
  ThermalInsight,
  ThermalMood,
} from "../types/temperature";
import { formatTemperature } from "./format";

/**
 * 物理常數：絕對零度（單位：K）。
 */
export const ABSOLUTE_ZERO_K = 0;

/**
 * 物理常數：太陽表面溫度（單位：K），作為滑桿與視覺化的上限參考。
 */
export const SOLAR_SURFACE_K = 5778;

export const TEMPERATURE_RANGE_OPTIONS: TemperatureRangeOption[] = [
  {
    code: "daily",
    label: "日常",
    description: "居家、戶外與冷藏環境",
    minKelvin: 223.15,
    maxKelvin: 333.15,
    stepCount: 440,
  },
  {
    code: "cooking",
    label: "烹飪",
    description: "冷凍、沖泡與烤箱溫度",
    minKelvin: 223.15,
    maxKelvin: 573.15,
    stepCount: 700,
  },
  {
    code: "science",
    label: "科學",
    description: "絕對零度至太陽表面",
    minKelvin: ABSOLUTE_ZERO_K,
    maxKelvin: SOLAR_SURFACE_K,
    stepCount: 1000,
  },
];

/**
 * 溫標與轉換公式設定，統一集中管理避免重複邏輯。
 */
export const TEMPERATURE_SCALES: TemperatureScale[] = [
  {
    code: "celsius",
    label: "攝氏 (°C)",
    symbol: "°C",
    toKelvin: (value) => value + 273.15,
    fromKelvin: (value) => value - 273.15,
  },
  {
    code: "fahrenheit",
    label: "華氏 (°F)",
    symbol: "°F",
    toKelvin: (value) => ((value + 459.67) * 5) / 9,
    fromKelvin: (value) => (value * 9) / 5 - 459.67,
  },
  {
    code: "kelvin",
    label: "絕對溫標 (K)",
    symbol: "K",
    toKelvin: (value) => value,
    fromKelvin: (value) => value,
  },
  {
    code: "rankine",
    label: "蘭氏 (°R)",
    symbol: "°R",
    toKelvin: (value) => (value * 5) / 9,
    fromKelvin: (value) => (value * 9) / 5,
  },
  {
    code: "reaumur",
    label: "列氏 (°Ré)",
    symbol: "°Ré",
    toKelvin: (value) => value * 1.25 + 273.15,
    fromKelvin: (value) => (value - 273.15) * 0.8,
  },
  {
    code: "newton",
    label: "牛頓氏 (°N)",
    symbol: "°N",
    toKelvin: (value) => value * (100 / 33) + 273.15,
    fromKelvin: (value) => (value - 273.15) * (33 / 100),
  },
];

/** 溫標代碼清單，方便驗證外部輸入。 */
export const TEMPERATURE_SCALE_CODES = TEMPERATURE_SCALES.map(
  (scale) => scale.code,
);

/**
 * 首頁英雄區塊使用的預設溫度清單。
 */
export const TEMPERATURE_PRESETS: TemperaturePreset[] = [
  { label: "絕對零度", value: 0, scale: "kelvin" },
  { label: "冰點", value: 0, scale: "celsius" },
  { label: "體溫", value: 98.6, scale: "fahrenheit" },
  { label: "咖啡沖泡", value: 92, scale: "celsius" },
  { label: "烤箱模式", value: 392, scale: "fahrenheit" },
  { label: "熔岩", value: 1300, scale: "celsius" },
  { label: "太陽表面", value: 5778, scale: "kelvin" },
];

/**
 * 允許輸入欄位使用的十進位格式，限制字元以避免 NaN。
 */
export const decimalPattern = /^-?\d*(\.\d*)?$/;

/**
 * 將貼上的文字整理成 decimalPattern 可接受的格式：全形字元、Unicode 負號、
 * 千分位，以及與目前溫標相同的單位。其他單位刻意保留，讓輸入被拒絕而非誤換算。
 */
export const normalizeNumericInput = (text: string, symbol: string): string => {
  // 不用 NFKC：它會把 10² 變成 102。
  let value = text
    .replace(/[\uFF01-\uFF5E]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0),
    )
    .replace(/\u2212/g, "-")
    .replace(/℃/g, "°C")
    .replace(/℉/g, "°F")
    .trim();
  if (value.endsWith(symbol)) value = value.slice(0, -symbol.length).trimEnd();
  return /^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(value)
    ? value.replaceAll(",", "")
    : value;
};

/**
 * 取得指定代碼的溫標設定。
 */
export const getScale = (code: TemperatureScaleCode): TemperatureScale => {
  const scale = TEMPERATURE_SCALES.find((item) => item.code === code);
  if (!scale) throw new Error(`Unknown temperature scale: ${code}`);
  return scale;
};

export const getTemperatureRange = (
  scale: TemperatureScale,
  mode: TemperatureRangeMode,
) => {
  const option =
    TEMPERATURE_RANGE_OPTIONS.find((item) => item.code === mode) ??
    TEMPERATURE_RANGE_OPTIONS[0];
  const normalize = (value: number) => Number(value.toFixed(8));
  const min = normalize(scale.fromKelvin(option.minKelvin));
  const max = normalize(scale.fromKelvin(option.maxKelvin));

  return {
    min,
    max,
    step: normalize((max - min) / option.stepCount) || 1,
  };
};

export const getMinimumTemperature = (scale: TemperatureScale): number =>
  scale.fromKelvin(ABSOLUTE_ZERO_K);

/**
 * 依照攝氏值回傳對應的熱感情境文字。
 */
export const getThermalMood = (celsiusValue: number): ThermalMood => {
  if (!Number.isFinite(celsiusValue)) {
    return {
      title: "等待輸入",
      description: "輸入溫度後即可取得對應的情境說明與建議。",
    };
  }

  if (celsiusValue <= -50) {
    return {
      title: "極地酷寒",
      description: "此溫度代表極端寒冷環境，需使用多層防寒裝備並注意結霜。",
    };
  }

  if (celsiusValue < 0) {
    return {
      title: "冰點以下",
      description: "低於純水在標準氣壓下的冰點，戶外環境可能出現結霜或結冰。",
    };
  }

  if (celsiusValue < 10) {
    return {
      title: "偏冷環境",
      description: "屬於明顯偏冷的日常環境，長時間停留時應留意保暖。",
    };
  }

  if (celsiusValue <= 26) {
    return {
      title: "舒適區間",
      description:
        "接近常見室內活動溫度，實際體感仍會受濕度、風速與個人狀況影響。",
    };
  }

  if (celsiusValue < 35) {
    return {
      title: "偏暖環境",
      description: "環境已偏暖，體感會隨濕度、日照與通風條件明顯變化。",
    };
  }

  if (celsiusValue < 60) {
    return {
      title: "高溫區間",
      description: "已高於一般環境溫度，不宜僅依數值推斷接觸或暴露安全性。",
    };
  }

  if (celsiusValue < 100) {
    return {
      title: "沸點逼近",
      description: "接近純水在標準氣壓下的沸點；實際沸點會隨氣壓與溶質改變。",
    };
  }

  if (celsiusValue < 500) {
    return {
      title: "高熱作業",
      description:
        "屬於烹飪或工業常見的高溫範圍，安全條件需依材料與設備規格判斷。",
    };
  }

  return {
    title: "極端高能",
    description: "已達極端高溫範圍，這裡的換算結果僅供單位與尺度比較。",
  };
};

export const getThermalInsights = (
  celsiusValue: number,
  mood = getThermalMood(celsiusValue),
): ThermalInsight[] => {
  if (!Number.isFinite(celsiusValue)) return [];

  const freezeDelta = celsiusValue;
  const boilDelta = celsiusValue - 100;

  return [
    mood,
    {
      title:
        freezeDelta >= 0
          ? `比冰點高 ${formatTemperature(Math.abs(freezeDelta))}°C`
          : `比冰點低 ${formatTemperature(Math.abs(freezeDelta))}°C`,
      description:
        freezeDelta >= 0
          ? "以純水、標準氣壓為基準；實際相態仍會受壓力與溶質影響。"
          : "以純水、標準氣壓為基準；低於冰點不代表所有液體都會結凍。",
    },
    {
      title:
        boilDelta >= 0
          ? `超過沸點 ${formatTemperature(Math.abs(boilDelta))}°C`
          : `距離沸點還差 ${formatTemperature(Math.abs(boilDelta))}°C`,
      description:
        boilDelta >= 0
          ? "高於純水的標準沸點；實際沸點與相態仍取決於壓力與成分。"
          : "以純水、標準氣壓為基準；海拔與溶質都會改變實際沸點。",
    },
  ];
};

/**
 * 去除浮點誤差（例如 212°F 得到 100.00000000000006），避免情境分界誤判
 * 與匯出雜訊；加 0 可將 -0 轉為 0。
 */
const removeFloatNoise = (value: number): number =>
  Number(value.toFixed(10)) + 0;

/**
 * 透過 Kelvin 做中間值，將任意溫標轉換為完整清單。
 */
export const createConversions = (
  scale: TemperatureScale,
  value: number,
): TemperatureConversion[] => {
  if (!Number.isFinite(value)) return [];
  const kelvin = scale.toKelvin(value);
  return TEMPERATURE_SCALES.map((targetScale) => ({
    ...targetScale,
    result:
      targetScale.code === scale.code
        ? value
        : removeFloatNoise(targetScale.fromKelvin(kelvin)),
  }));
};
