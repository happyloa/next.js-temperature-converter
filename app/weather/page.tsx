import type { Metadata } from "next";
import { WeatherDashboard } from "../components/weather/WeatherDashboard";
import { SHARED_OPEN_GRAPH } from "../lib/site";

export const metadata: Metadata = {
  title: "全球城市天氣",
  description:
    "搜尋全球城市的即時天氣、European AQI、PM2.5、紫外線與 7 至 14 日溫度預報。",
  alternates: { canonical: "/weather" },
  openGraph: {
    ...SHARED_OPEN_GRAPH,
    url: "/weather",
    title: "全球城市天氣 | 溫度工作室",
    description: "即時天氣、空氣品質、紫外線與 14 日溫度預報。",
    // 根目錄的 opengraph-image 不會套用到自訂 openGraph 的子路由。
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Temperature Studio",
      },
    ],
  },
};

export default function WeatherPage() {
  return <WeatherDashboard defaultQuery="Taipei" />;
}
