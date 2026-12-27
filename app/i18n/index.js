/**
 * 管理画面の言語の切り替え（ボタンは作らない。スタッフの管理画面の言語に合わせる）。
 *
 * - 言語: Shopify が埋め込みアプリを開くときに付ける `locale` パラメータ
 *   （https://shopify.dev/docs/apps/build/localize-your-app）。"ja" で始まれば日本語、それ以外は英語。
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
  return String(raw ?? "").trim().toLowerCase().startsWith("ja") ? "ja" : "en";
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
    return text.replace(/\{(\w+)\}/g, (whole, name) => (vars[name] != null ? String(vars[name]) : whole));
  };
}
