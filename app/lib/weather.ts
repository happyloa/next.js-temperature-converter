/**
 * Open-Meteo weather code 對應的中文描述。
 */
const WEATHER_CODE_MAP: Record<number, string> = {
  0: "晴朗無雲",
  1: "大致晴朗",
  2: "局部多雲",
  3: "陰天",
  45: "有霧",
  48: "霧凇",
  51: "毛毛雨",
  53: "中等毛毛雨",
  55: "毛毛雨偏強",
  56: "凍毛毛雨",
  57: "凍毛毛雨偏強",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  66: "凍雨",
  67: "凍雨偏強",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  77: "雪粒",
  80: "短暫小陣雨",
  81: "短暫中陣雨",
  82: "短暫強陣雨",
  85: "短暫小陣雪",
  86: "短暫強陣雪",
  95: "雷雨",
  96: "雷陣雨伴隨冰雹",
  99: "強雷陣雨伴隨冰雹",
};

export type WeatherPreset = {
  label: string;
  query: string;
};

export type WeatherLevel = {
  label: string;
  tone: "good" | "fair" | "moderate" | "poor" | "danger";
  guidance: string;
};

/**
 * 預設城市清單，方便快速體驗。
 * 使用英文搜尋以確保 Open-Meteo API 的準確性。
 */
export const WEATHER_PRESETS: WeatherPreset[] = [
  { label: "台北", query: "Taipei" },
  { label: "台中", query: "Taichung" },
  { label: "高雄", query: "Kaohsiung" },
  { label: "台南", query: "Tainan" },
  { label: "東京", query: "Tokyo" },
  { label: "大阪", query: "Osaka" },
  { label: "首爾", query: "Seoul" },
  { label: "新加坡", query: "Singapore" },
  { label: "曼谷", query: "Bangkok" },
  { label: "紐約", query: "New York" },
  { label: "倫敦", query: "London" },
  { label: "巴黎", query: "Paris" },
  { label: "柏林", query: "Berlin" },
  { label: "雪梨", query: "Sydney" },
  { label: "羅馬", query: "Rome" },
  { label: "杜拜", query: "Dubai" },
  { label: "多倫多", query: "Toronto" },
  { label: "溫哥華", query: "Vancouver" },
];

/**
 * Open-Meteo 的地名搜尋對繁體中文支援不完整：「台北」查無結果，
 * 「高雄」會得到四川的同名地點。這裡補上預設城市以外，以中文搜尋
 * 會找不到或找錯的台灣縣市與常見旅遊城市。
 */
const CITY_NAME_QUERIES: Record<string, string> = {
  新北: "New Taipei",
  基隆: "Keelung",
  桃園: "Taoyuan",
  新竹: "Hsinchu",
  苗栗: "Miaoli",
  彰化: "Changhua",
  嘉義: "Chiayi",
  屏東: "Pingtung",
  宜蘭: "Yilan",
  花蓮: "Hualien",
  台東: "Taitung",
  澎湖: "Magong",
  金門: "Kinmen",
  雲林: "Douliu",
  連江: "Nangan",
  馬祖: "Nangan",
  南投: "南投",
  斗六: "Douliu",
  豐原: "Fengyuan",
  員林: "Yuanlin",
  埔里: "Puli",
  鳳山: "Fengshan",
  左營: "Zuoying",
  美濃: "Meinong",
  恆春: "Hengchun",
  墾丁: "Hengchun",
  馬公: "Magong",
  新店: "新店區",
  板橋: "Banqiao",
  福岡: "Fukuoka",
  札幌: "Sapporo",
  沖繩: "Naha",
  那霸: "Naha",
  橫濱: "Yokohama",
  神戶: "Kobe",
  仙台: "Sendai",
  廣島: "Hiroshima",
  金澤: "Kanazawa",
  奈良: "Nara",
  岡山: "Okayama",
  長崎: "Nagasaki",
  熊本: "Kumamoto",
  鹿兒島: "Kagoshima",
  靜岡: "Shizuoka",
  箱根: "Hakone",
  輕井澤: "Karuizawa",
  高山: "Takayama",
  青森: "Aomori",
  函館: "Hakodate",
  旭川: "Asahikawa",
  高松: "Takamatsu",
  石垣: "Ishigaki",
  石垣島: "Ishigaki",
  福島: "Fukushima",
  德島: "Tokushima",
  釜山: "Busan",
  濟州: "Jeju City",
  慶州: "Gyeongju",
  大邱: "Daegu",
  仁川: "Incheon",
  廈門: "Xiamen",
  青島: "Qingdao",
  溫州: "Wenzhou",
  揚州: "Yangzhou",
  河內: "Hanoi",
  胡志明: "Ho Chi Minh City",
  普吉島: "Phuket",
  芭達雅: "Pattaya",
  蘇美島: "Ko Samui",
  華欣: "Hua Hin",
  芽莊: "Nha Trang",
  暹粒: "Siem Reap",
  長灘島: "Boracay",
  宿霧: "Cebu City",
  峇里島: "Denpasar",
  夏威夷: "Honolulu",
  火奴魯魯: "Honolulu",
  帛琉: "Koror",
  日內瓦: "Geneva",
  琉森: "Luzern",
  伯恩: "Bern",
  薩爾斯堡: "Salzburg",
  薩爾茨堡: "Salzburg",
  波多: "Porto",
  米蘭: "Milan",
  佛羅倫斯: "Florence",
  那不勒斯: "Naples",
  巴塞隆納: "Barcelona",
  塞維亞: "Sevilla",
  里斯本: "Lisbon",
  曼徹斯特: "Manchester",
  開羅: "Cairo",
  卡薩布蘭加: "Casablanca",
  約翰尼斯堡: "Johannesburg",
  杜哈: "Doha",
  阿布達比: "Abu Dhabi",
  特拉維夫: "Tel Aviv",
  雷克雅維克: "Reykjavik",
  基輔: "Kyiv",
  威靈頓: "Wellington",
  布里斯本: "Brisbane",
  伯斯: "Perth",
  休士頓: "Houston",
  蒙特婁: "Montreal",
  維多利亞: "Victoria",
  卡加利: "Calgary",
  納許維爾: "Nashville",
  坎培拉: "Canberra",
};

const CITY_QUERIES = new Map([
  ...Object.entries(CITY_NAME_QUERIES),
  ...WEATHER_PRESETS.map(({ label, query }) => [label, query] as const),
]);

/** 將已知的中文城市名稱換成可正確搜尋的英文名稱，其餘原樣回傳。 */
export const resolveCityQuery = (query: string): string =>
  CITY_QUERIES.get(query.replaceAll("臺", "台").replace(/[市縣區鎮]$/, "")) ??
  query;

export const getWeatherDescription = (code: number): string =>
  WEATHER_CODE_MAP[code] ?? "天氣狀況不明，請再試一次。";

export const getEuropeanAqiLevel = (value: number): WeatherLevel => {
  if (value < 20) {
    return { label: "良好", tone: "good", guidance: "適合一般戶外活動" };
  }
  if (value < 40) {
    return { label: "尚可", tone: "fair", guidance: "敏感族群可留意空氣變化" };
  }
  if (value < 60) {
    return {
      label: "普通",
      tone: "moderate",
      guidance: "敏感族群宜減少長時間戶外活動",
    };
  }
  if (value < 80) {
    return { label: "不佳", tone: "poor", guidance: "建議減少長時間戶外活動" };
  }
  if (value < 100) {
    return {
      label: "非常不佳",
      tone: "danger",
      guidance: "應避免劇烈戶外活動",
    };
  }
  return {
    label: "極差",
    tone: "danger",
    guidance: "建議留在室內並留意官方資訊",
  };
};

export const getUvLevel = (value: number): WeatherLevel => {
  if (value < 3) {
    return { label: "低", tone: "good", guidance: "一般情況下風險較低" };
  }
  if (value < 6) {
    return {
      label: "中等",
      tone: "fair",
      guidance: "中午時段建議做好基本防曬",
    };
  }
  if (value < 8) {
    return {
      label: "高",
      tone: "moderate",
      guidance: "需要遮蔭、衣物與防曬保護",
    };
  }
  if (value < 11) {
    return {
      label: "很高",
      tone: "poor",
      guidance: "應加強防護並縮短曝曬時間",
    };
  }
  return { label: "極高", tone: "danger", guidance: "應避免中午時段曝曬" };
};

export type WeatherIconKind =
  "clear" | "partly-cloudy" | "cloudy" | "fog" | "rain" | "snow" | "storm";

export const getWeatherIconKind = (code: number): WeatherIconKind => {
  if (code === 0) return "clear";
  if (code <= 2) return "partly-cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "rain";
};
