// 商品ページ（お客様向け）の既定の文を、お客様の言語に合わせる試験（とりまとめ側の答え 12/31 を固定する）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localizeStorefrontDefaults, STOREFRONT_DEFAULT_FIELDS, STOREFRONT_DICTIONARIES } from "../../app/i18n/storefront/index.js";

const ja = STOREFRONT_DICTIONARIES.ja;
// 英訳は ③ で入れるので、試験では仮の英語の辞書を使う
const dicts = {
  ja,
  en: Object.fromEntries(Object.keys(ja).map((k) => [k, `EN:${k}`])),
};
function jaConfig() {
  return {
    quantity: { quantityLabel: ja.quantityLabel, showQuantity: true },
    labels: { inStock: ja["labels.inStock"], lowStock: ja["labels.lowStock"], outOfStock: ja["labels.outOfStock"] },
    messages: { loading: ja["messages.loading"], empty: ja["messages.empty"], error: ja["messages.error"] },
    future: {
      orderPickButtonLabel: ja["orderPick.buttonLabel"],
      orderPickAddedLabel: ja["orderPick.addedLabel"],
      orderPickModalTitle: ja["orderPick.modalTitle"],
      orderPickModalBody: ja["orderPick.modalBody"],
      regionUnsetLabel: ja.regionUnsetLabel,
      showOrderPickButton: true,
    },
    symbols: { inStock: "◯" },
  };
}

test("日本語のお客様・言語が分からないときは、今と同じ文（config をそのまま返す）", () => {
  for (const locale of ["ja", "ja-JP", null, undefined, "", "日本語"]) {
    const config = jaConfig();
    assert.equal(localizeStorefrontDefaults(config, locale, dicts), config, String(locale));
  }
});

test("日本語の既定の文と完全に同じ文は、ja 以外のお客様には英語の既定の文になる", () => {
  const out = localizeStorefrontDefaults(jaConfig(), "en-US", dicts);
  for (const [section, key, dictKey] of STOREFRONT_DEFAULT_FIELDS) {
    assert.equal(out[section][key], `EN:${dictKey}`, `${section}.${key}`);
  }
  // 文でない設定はそのまま
  assert.equal(out.quantity.showQuantity, true);
  assert.equal(out.future.showOrderPickButton, true);
  assert.equal(out.symbols.inStock, "◯");
});

test("お店が少しでも変えた文は、どの言語のお客様にもそのまま出す", () => {
  const config = jaConfig();
  config.labels.inStock = "在庫あり！";
  config.messages.empty = "現在、この商品の店舗在庫はありません。 ";
  config.future.regionUnsetLabel = "そのほか";
  const out = localizeStorefrontDefaults(config, "fr", dicts);
  assert.equal(out.labels.inStock, "在庫あり！");
  assert.equal(out.messages.empty, "現在、この商品の店舗在庫はありません。 ");
  assert.equal(out.future.regionUnsetLabel, "そのほか");
  assert.equal(out.labels.lowStock, "EN:labels.lowStock");
});

test("英訳が無いキーは日本語のまま（③ の前は英語のお客様にも今と同じ文）", () => {
  const config = jaConfig();
  assert.deepEqual(localizeStorefrontDefaults(config, "en"), config);
});

test("辞書の日本語は、サーバーの既定の文（buildGlobalConfig）と同じ", () => {
  const src = readFileSync("app/routes/apps.location-stock.js", "utf8");
  for (const text of Object.values(ja)) assert.ok(src.includes(JSON.stringify(text)), text);
});

test("店頭はお客様の言語を App Proxy に渡す（無いときは送らない）", () => {
  const liquid = readFileSync("extensions/location-stock-theme/snippets/location-stock-indicator.liquid", "utf8");
  assert.match(liquid, /"locale": \{\{ request\.locale\.iso_code \| json \}\}/);
  const js = readFileSync("extensions/location-stock-theme/assets/location-stock-indicator.js", "utf8");
  assert.match(js, /if \(typeof boot\.locale === "string" && boot\.locale\) url \+= "&locale=" \+ encodeURIComponent\(boot\.locale\);/);
});
