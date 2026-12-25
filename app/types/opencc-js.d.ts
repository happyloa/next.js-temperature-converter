// 套件只為主要入口提供型別；字典檔的內容是「簡 繁 繁|簡 繁」格式的字串。
declare module "opencc-js/dict/*" {
  const dictionary: string;
  export default dictionary;
}
