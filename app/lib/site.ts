const DEFAULT_SITE_URL = "https://next-js-temperature-convert.vercel.app";

/** 解析公開網站網址；未設定時使用正式站網址，並移除結尾斜線以便組合路徑。 */
export const resolveSiteUrl = (value: string | undefined): string => {
  let url = value?.trim() || DEFAULT_SITE_URL;
  // 用迴圈而非 /\/+$/：該樣式遇到大量斜線時，比對時間呈平方成長。
  while (url.endsWith("/")) url = url.slice(0, -1);
  return url;
};

export const SITE_URL = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/** 頁面的 openGraph 會整個取代 layout 的設定，因此共用欄位需在每頁展開。 */
export const SHARED_OPEN_GRAPH = {
  type: "website",
  locale: "zh_TW",
  siteName: "溫度工作室",
} as const;
