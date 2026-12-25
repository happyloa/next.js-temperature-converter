import type { Metadata } from "next";
import { TemperatureStudioClient } from "./components/TemperatureStudioClient";
import { SHARED_OPEN_GRAPH } from "./lib/site";

export const metadata: Metadata = {
  // 與 layout 同層的頁面不會套用 title.template。
  title: { absolute: "溫度轉換器 | 溫度工作室" },
  description:
    "即時換算攝氏、華氏、Kelvin、Rankine、Réaumur 與 Newton 六種溫標，支援常用情境、洞察與歷史紀錄。",
  alternates: { canonical: "/" },
  openGraph: {
    ...SHARED_OPEN_GRAPH,
    url: "/",
    title: "溫度轉換器 | 溫度工作室",
    description: "六種溫標即時換算、常用情境與歷史紀錄。",
  },
};

export default function TemperaturePage() {
  return <TemperatureStudioClient />;
}
