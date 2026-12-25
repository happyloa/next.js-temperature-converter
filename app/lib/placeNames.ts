/** Open-Meteo 的中文地名簡繁混雜，這裡統一顯示用的名稱並補足搜尋用的寫法。 */

type PlaceNames = {
  name: string;
  country?: string;
  country_code?: string;
  admin1?: string;
  admin2?: string;
  admin3?: string;
};

const HAN_CHARACTER = /\p{Script=Han}/u;

const ADMINISTRATIVE_SUFFIX = /[市縣县區区鎮镇鄉乡村省]$/;

/** 雙北的第一級行政區在來源資料中的錯誤名稱；正確的縣市已在下一級。 */
const INVALID_REGION = "中国台北";

/** 只有出現中文時才下載字典；下載失敗時沿用原文，不影響天氣查詢。 */
const loadConverter = async (text: string) => {
  if (!HAN_CHARACTER.test(text)) return null;
  try {
    return await import("./chineseCharacters");
  } catch (error) {
    console.error("loadConverter", error);
    return null;
  }
};

/** 將地名轉為繁體中文。 */
export async function toTraditionalPlaces<T extends PlaceNames>(
  places: T[],
): Promise<T[]> {
  const converter = await loadConverter(
    places
      .flatMap(({ name, country, admin1, admin2, admin3 }) => [
        name,
        country,
        admin1,
        admin2,
        admin3,
      ])
      .join(""),
  );
  if (!converter) return places;

  return places.map((place) => {
    const convertText = (text: string) =>
      place.country_code === "TW"
        ? // 苗栗「南庄」的正式名稱就是「庄」。
          text.split("庄").map(converter.toTraditional).join("庄")
        : converter.toTraditional(text);
    const convertRegion = (text: string | undefined) =>
      text === undefined || text === INVALID_REGION
        ? undefined
        : convertText(text);

    return {
      ...place,
      name: convertText(place.name),
      country: convertRegion(place.country),
      admin1: convertRegion(place.admin1),
      admin2: convertRegion(place.admin2),
      admin3: convertRegion(place.admin3),
    };
  });
}

/**
 * 搜尋索引只比對原字形，因此中文查詢需要再加上簡體寫法；許多城市也只以
 * 「長沙市」這類全名收錄，單獨搜尋「長沙」只會找到同名的村落。
 */
export async function getSearchNames(query: string): Promise<string[]> {
  if (!HAN_CHARACTER.test(query)) return [query];
  const converter = await loadConverter(query);
  const simplified = converter?.toSimplified(query) ?? query;
  const names = [query, simplified];
  if (!ADMINISTRATIVE_SUFFIX.test(query)) {
    names.push(`${query}市`, `${simplified}市`);
  }
  return [...new Set(names)];
}
