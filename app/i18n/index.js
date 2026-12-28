/**
 * 管理画面の言語の切り替え（ボタンは作らない。スタッフの管理画面の言語に合わせる）。
 *
 * - 言語: Shopify が埋め込みアプリを開くときに付ける `locale` パラメータ
 *   （https://shopify.dev/docs/apps/build/localize-your-app）。無いときは App Bridge の言語（shopify.config.locale）。
 * - 決め方（全アプリ共通 12/27）: 無い・空・読めない → ja ／ ja で始まる → ja ／ それ以外（en・fr など）→ en
 *   ／ 辞書に無いキー → 日本語 ／ 差し込みは {{name}}（Shopify の locales と同じ）／ 一度分かった言語は画面を移っても保つ
 * - 文: locales/ja.js と locales/en.js に「キー: 文」で置く。キーは "画面.名前" の形。
 * - en.js に無いキーは ja.js の文を出す。英訳は画面ごとにまとめて en.js に足すので、
 *   訳し終えるまでは英語の管理画面でも今までどおり日本語が出る（半分だけ英語にならない）。
 * - 日本語の表示が 1 文字も変わらないことは tests/i18n/ で確かめる。
 */
import ja from "./locales/ja.js";
import en from "./locales/en.js";

export const DICTIONARIES = Object.freeze({ ja, en });

/** @returns {"ja"|"en"} */
export function resolveLocale(raw) {
  const lang = languagePart(raw);
  if (!lang) return "ja";
  return lang === "ja" ? "ja" : "en";
}

/** "ja-JP"・"en_US" などの言語の部分（2〜3 文字）。読めなければ null */
function languagePart(raw) {
  if (typeof raw !== "string") return null;
  const lang = raw.trim().toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2,3}$/.test(lang) ? lang : null;
}

/** 言語が分かったか（URL に locale が無ければ App Bridge の言語を見るため） */
export function hasLocale(raw) {
  return languagePart(raw) !== null;
}

/**
 * 画面の言語の次の値。一度 URL で分かった言語は変えない（画面を移っても保つ）。
 * URL に無かったときだけ App Bridge の言語を使う。
 */
export function nextLocale({ current, knownFromUrl, appBridgeLocale }) {
  if (knownFromUrl) return current;
  return hasLocale(appBridgeLocale) ? resolveLocale(appBridgeLocale) : current;
}

/**
 * @param {"ja"|"en"|string} locale
 * @returns {(key: string, vars?: Record<string, string|number>) => string}
 */
export function createT(locale, dictionaries = DICTIONARIES) {
  const primary = dictionaries[resolveLocale(locale)] ?? {};
  const fallback = dictionaries.ja ?? {};
  return function t(key, vars) {
    const text = primary[key] ?? fallback[key] ?? key;
    if (!vars) return text;
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name) => (vars[name] != null ? String(vars[name]) : whole));
  };
}
