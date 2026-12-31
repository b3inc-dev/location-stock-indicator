// 商品ページ（お客様向け）の既定の文を、お客様の言語に合わせる。
// - 言語は店頭の Liquid の request.locale.iso_code を App Proxy に locale として渡したもの。
//   決め方は管理画面と同じ（無い・読めない → ja、ja 以外 → en。app/i18n/index.js の resolveLocale）。
// - 保存されている文が「日本語の既定の文と完全に同じ」なら設定なしとみなし、お客様の言語の既定の文にする
//   （とりまとめ側の答え 12/31）。お店が少しでも変えた文は、どの言語でもそのまま出す。
// - 英訳（en）は ③ で入れる。無いキーは日本語のまま（全アプリ共通の決まり）。
import { resolveLocale } from "../index.js";
import ja from "./ja.js";
import en from "./en.js";

export const STOREFRONT_DICTIONARIES = { ja, en };

// config の中のどこが既定の文か（[区分, キー, 辞書のキー]）
export const STOREFRONT_DEFAULT_FIELDS = [
  ["quantity", "quantityLabel", "quantityLabel"],
  ["labels", "inStock", "labels.inStock"],
  ["labels", "lowStock", "labels.lowStock"],
  ["labels", "outOfStock", "labels.outOfStock"],
  ["messages", "loading", "messages.loading"],
  ["messages", "empty", "messages.empty"],
  ["messages", "error", "messages.error"],
  ["future", "orderPickButtonLabel", "orderPick.buttonLabel"],
  ["future", "orderPickAddedLabel", "orderPick.addedLabel"],
  ["future", "orderPickModalTitle", "orderPick.modalTitle"],
  ["future", "orderPickModalBody", "orderPick.modalBody"],
  ["future", "regionUnsetLabel", "regionUnsetLabel"],
];

// 空のまま店頭（JS）に渡し、店頭が日本語の既定の文を出すところ。
// ja 以外のお客様には、空のときだけサーバーでその言語の既定の文を入れる（お店が入れた文はそのまま）。
export const STOREFRONT_EMPTY_DEFAULT_FIELDS = [
  ["future", "nearbyHeading", "nearby.heading"],
  ["future", "nearbyIntroMessage", "nearby.introMessage"],
  ["future", "nearbyLoadingMessage", "nearby.loadingMessage"],
  ["future", "nearbyUnavailableMessage", "nearby.unavailableMessage"],
  ["future", "nearbyNotFoundMessage", "nearby.notFoundMessage"],
  ["future", "orderPickModalCartLabel", "orderPick.modalCartLabel"],
  ["future", "orderPickModalContinueLabel", "orderPick.modalContinueLabel"],
];

/**
 * buildGlobalConfig が作った config の既定の文を、お客様の言語のものに置き換えた新しい config を返す。
 * 日本語のお客様（と言語が分からないとき）は、渡した config をそのまま返す。
 */
export function localizeStorefrontDefaults(config, rawLocale, dicts = STOREFRONT_DICTIONARIES) {
  const locale = resolveLocale(rawLocale);
  if (locale === "ja" || !config || typeof config !== "object") return config;
  const target = dicts[locale] || {};
  const base = dicts.ja || {};
  const next = { ...config };
  for (const [section, key, dictKey] of STOREFRONT_DEFAULT_FIELDS) {
    const current = config[section]?.[key];
    const jaDefault = base[dictKey];
    const localized = target[dictKey];
    if (typeof current !== "string" || typeof localized !== "string") continue;
    if (current !== jaDefault) continue; // お店が変えた文はそのまま
    next[section] = { ...next[section], [key]: localized };
  }
  for (const [section, key, dictKey] of STOREFRONT_EMPTY_DEFAULT_FIELDS) {
    const current = config[section]?.[key];
    const localized = target[dictKey];
    if (typeof localized !== "string" || localized === "") continue;
    if (current !== "" && current !== base[dictKey]) continue; // 空か日本語の既定と同じときだけ
    next[section] = { ...next[section], [key]: localized };
  }
  return next;
}
