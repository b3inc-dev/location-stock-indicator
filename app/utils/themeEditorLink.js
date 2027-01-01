// ホームの「商品ページに表示」のリンク。
/**
 * テーマエディタで商品ページのメインのセクションにアプリのブロックを足すリンク（App Store 要件 5.1: 入れ方の案内）
 * https://shopify.dev/docs/apps/build/online-store/theme-app-extensions/configuration#app-blocks-for-themes
 * @param {string} shop  例: "xxx.myshopify.com"
 * @param {string} apiKey  アプリの client_id
 * @returns {string|null}
 */
export function themeEditorAddBlockUrl(shop, apiKey) {
  if (!shop || !apiKey) return null;
  // 店のドメインは xxx.myshopify.com の形だけ（それ以外は作らない。#46 と同じ）
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop)) return null;
  const params = new URLSearchParams({
    template: "product",
    addAppBlockId: `${apiKey}/location-stock-indicator`,
    target: "mainSection",
  });
  return `https://${shop}/admin/themes/current/editor?${params.toString()}`;
}
