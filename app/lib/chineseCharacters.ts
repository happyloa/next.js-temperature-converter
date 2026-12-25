/**
 * 地名用的簡繁字元轉換。字典約 30 KB，請透過 placeNames.ts 動態載入。
 *
 * 只用字元表而不用 OpenCC 的詞庫（約 1 MB），一對多的字以地名慣用寫法為準。
 */

import simplifiedToTraditional from "opencc-js/dict/STCharacters";
import taiwanVariants from "opencc-js/dict/TWVariants";

/** 地名中通常維持原字，例如馬德里、皇后鎮、塔什干、咸陽、岳陽、斗六、朴子。 */
const UNCHANGED_CHARACTERS = "里后干咸岳斗余台岩厘夸于范朴涌淀占筑采游";

/** 無法逐字判斷，或台灣有慣用譯名的地名。 */
const PLACE_NAMES = [
  ["悉尼", "雪梨"],
  ["迪拜", "杜拜"],
  ["沈阳", "瀋陽"],
  ["冲", "沖"],
  ["钟楼", "鐘樓"],
  ["余姚", "餘姚"],
  ["漓江", "灕江"],
] as const;

const parseDictionary = (dictionary: string) =>
  dictionary.split("|").map((entry) => entry.split(" "));

const taiwanForms = new Map(
  parseDictionary(taiwanVariants).map(([standard, taiwan]) => [
    standard,
    taiwan,
  ]),
);

const traditionalCharacters = new Map<string, string>();
const simplifiedCharacters = new Map<string, string>();

for (const [simplified, ...candidates] of parseDictionary(
  simplifiedToTraditional,
)) {
  const forms = candidates.map((form) => taiwanForms.get(form) ?? form);
  if (!UNCHANGED_CHARACTERS.includes(simplified)) {
    traditionalCharacters.set(simplified, forms[0]);
  }
  for (const form of [...candidates, ...forms]) {
    if (form !== simplified && !simplifiedCharacters.has(form)) {
      simplifiedCharacters.set(form, simplified);
    }
  }
}

const replaceCharacters = (text: string, characters: Map<string, string>) =>
  Array.from(text, (character) => characters.get(character) ?? character).join(
    "",
  );

export const toTraditional = (text: string): string =>
  replaceCharacters(
    PLACE_NAMES.reduce(
      (result, [simplified, traditional]) =>
        result.replaceAll(simplified, traditional),
      text,
    ),
    traditionalCharacters,
  );

export const toSimplified = (text: string): string =>
  replaceCharacters(
    PLACE_NAMES.reduce(
      (result, [simplified, traditional]) =>
        result.replaceAll(traditional, simplified),
      text,
    ),
    simplifiedCharacters,
  );
