"use client";
import type { FC } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { parseLocalDate } from "../lib/format";
import type { DailyForecast } from "../types/weather";

interface WeatherChartProps {
  data: DailyForecast[];
  unit?: string;
}

// SVG and tooltip styles inherit theme changes directly from CSS.
const colors = {
  grid: "var(--edge-subtle)",
  axisText: "var(--ink-subtle)",
  axisLine: "var(--edge-strong)",
  tooltipBg: "var(--surface-strong)",
  tooltipBorder: "var(--edge-subtle)",
  high: "var(--ink-medium)",
  low: "var(--accent-label)",
};

const weekdayFormatter = new Intl.DateTimeFormat("zh-TW", { weekday: "short" });
const tooltipDateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "short",
  day: "numeric",
  weekday: "short",
});

const formatTickDate = (value: string) => {
  const date = parseLocalDate(value);
  const weekday = weekdayFormatter.format(date).replace("週", "");
  return `${date.getMonth() + 1}/${date.getDate()}(${weekday})`;
};

/**
 * Weather trend chart showing the selected forecast range.
 */
export const WeatherChart: FC<WeatherChartProps> = ({ data, unit = "°C" }) => {
  if (data.length === 0) {
    return (
      <div className="flex h-full min-h-64 items-center justify-center border border-dashed border-edge-subtle bg-surface-light text-sm text-ink-subtle">
        暫無預報資料
      </div>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3"
      // 不用 role="img"：圖表本身可用鍵盤聚焦並以方向鍵查看各日數值。
      role="group"
      aria-label={`${data.length} 日最高溫與最低溫折線圖`}
    >
      <h3 className="shrink-0 text-sm font-medium text-ink-medium">
        {data.length} 日溫度趨勢
      </h3>
      <div className="min-h-0 flex-1 w-full">
        <LineChart
          responsive
          style={{ width: "100%", height: "100%" }}
          data={data}
          margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={colors.grid}
            opacity={0.5}
          />
          <XAxis
            dataKey="date"
            tickFormatter={formatTickDate}
            tick={{ fill: colors.axisText, fontSize: 13 }}
            axisLine={{ stroke: colors.axisLine }}
            tickLine={{ stroke: colors.axisLine }}
          />
          <YAxis
            width="auto"
            tick={{ fill: colors.axisText, fontSize: 13 }}
            axisLine={{ stroke: colors.axisLine }}
            tickLine={{ stroke: colors.axisLine }}
            tickFormatter={(value) => `${value}${unit}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: colors.tooltipBg,
              border: `1px solid ${colors.tooltipBorder}`,
              borderRadius: "0",
              fontSize: "14px",
            }}
            labelFormatter={(label) =>
              tooltipDateFormatter.format(parseLocalDate(`${label}`))
            }
            formatter={(value, name) => {
              const numValue = typeof value === "number" ? value : 0;
              return [
                `${numValue.toFixed(1)}${unit}`,
                name === "high" ? "最高" : "最低",
              ];
            }}
          />
          <Line
            type="monotone"
            dataKey="high"
            stroke={colors.high}
            strokeWidth={2}
            dot={{ fill: colors.high, strokeWidth: 0, r: 3 }}
            activeDot={{
              r: 5,
              stroke: colors.high,
              strokeWidth: 2,
              fill: colors.tooltipBg,
            }}
            name="high"
          />
          <Line
            type="monotone"
            dataKey="low"
            stroke={colors.low}
            strokeWidth={2}
            dot={{ fill: colors.low, strokeWidth: 0, r: 3 }}
            activeDot={{
              r: 5,
              stroke: colors.low,
              strokeWidth: 2,
              fill: colors.tooltipBg,
            }}
            name="low"
          />
        </LineChart>
      </div>
      <div className="flex items-center justify-start gap-6 text-xs text-ink-subtle">
        <span className="flex items-center gap-1">
          <span
            className="inline-block h-2 w-2"
            style={{ backgroundColor: colors.high }}
          />
          最高溫
        </span>
        <span className="flex items-center gap-1">
          <span
            className="inline-block h-2 w-2"
            style={{ backgroundColor: colors.low }}
          />
          最低溫
        </span>
      </div>
    </div>
  );
};
