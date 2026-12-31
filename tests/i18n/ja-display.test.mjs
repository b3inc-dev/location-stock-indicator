// 英語の切り替えの仕組み（app/i18n）の試験。日本語の表示が 1 文字も変わらないことをここで止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createT, hasLocale, localeSource, resolveLocale, DICTIONARIES } from "../../app/i18n/index.js";

// 辞書に移した日本語の文は、移す前と同じでなければならない（移すたびにここへ足す）
const JA_FIXED = {
  "nav.locations": "ロケーション設定",
  "nav.settings": "在庫表示設定",
  "nav.analytics": "分析",
  "nav.plan": "料金プラン",
  "home.heading": "ホーム",
  "home.delivery.title": "配送とローカルデリバリーの表示",
  "home.delivery.body1": "ロケーション一覧の「配送できる」「ローカルデリバリーできる」は、Shopify の配送プロファイルの設定から読み取ります。並び順の「配送できるロケーションを先に」なども同じ設定を使います。",
  "home.delivery.body2": "設定 → 配送と配達 → 配送プロファイルで、ロケーションを足してゾーンを作ると出ます。ゾーン名に「Local delivery」「ローカル」「東京都」などが入ると、ローカルデリバリーとみなします。",
  "home.delivery.open": "配送の設定を開く",
  "home.plan.lite": "Lite（7日間トライアル中）",
  "home.plan.none": "まだ選んでいません",
  "home.step1.title": "1. ロケーション設定",
  "home.step1.description": "商品ページに出すロケーションと、その名前・並び順を決めます。",
  "home.step1.open": "ロケーション設定を開く",
  "home.step2.title": "2. 在庫表示設定",
  "home.step2.description": "在庫マーク（◯△✕）、在庫数の出し方、在庫の状態の言葉などを決めます。",
  "home.step2.open": "在庫表示設定を開く",
  "home.step3.title": "3. 商品ページに表示",
  "home.step3.description": "テーマエディタが開き、商品ページに在庫表示のブロックが追加されます。位置を決めて保存してください。",
  "home.step3.open": "テーマエディタで追加する",
  "home.plan.kicker": "今の料金プラン",
  "home.plan.choose": "料金プランを選ぶ",
  "home.plan.liteUpsell": "Pro にすると、すべての機能を使えます。",
  "home.plan.view": "料金プランを見る",
  "home.plan.allFeatures": "すべての機能を使えます。",
  "home.plan.devStoreFree": "開発ストアなので、料金はかかりません。",
  "home.locations.kicker": "ロケーションの数",
  "home.locations.unit": "か所",
  "settings.error.loadShop": "お店の情報を読み取れませんでした。画面を開き直してから、もう一度お試しください。",
  "settings.error.loadShopOnSave": "お店の情報を読み取れませんでした。画面を開き直してから、もう一度保存してください。",
  "settings.error.saveFailed": "保存に失敗しました。",
  "settings.error.shopify": "Shopify に保存できませんでした。時間をおいて、もう一度保存してください。",
  "settings.toast.saved": "保存しました",
  "settings.error.heading": "保存できませんでした",
  "settings.heading": "在庫表示設定",
  "settings.save": "保存",
  "settings.discard": "破棄",
  "settings.thresholds.title": "在庫の境目",
  "settings.thresholds.description": "在庫数がいくつのときに「在庫なし」「残りわずか」「在庫あり」とするかを決めます。2 つの数の間は「残りわずか」になります。",
  "settings.symbols.title": "在庫マーク",
  "settings.symbols.description": "商品ページの在庫と凡例に出すマークです。絵文字（例: 😊 / ⚠️ / ❌）も使えます。",
  "settings.quantity.title": "在庫数の前後の文字",
  "settings.quantity.description": "在庫数の前に付ける言葉と、数を囲む文字です。在庫数を出すかどうかは、テーマのアプリブロックで決めます。",
  "settings.labels.title": "在庫の状態の言葉",
  "settings.labels.description": "マークと一緒に出す言葉です。凡例と在庫の一覧の両方で使います。",
  "settings.messages.title": "お知らせの文",
  "settings.messages.description": "読み込み中・在庫がないとき・読み込めなかったときに商品ページに出す文です。空欄のときはアプリの決まりの文を出します。",
  "settings.notice.title": "注意書き",
  "settings.notice.description": "すべての商品ページに同じように出したい注意書きです。",
  "settings.display.title": "表示のしかた",
  "settings.display.description": "凡例と注意書きを出すか、1 行に何を出すか、区切りの文字を決めます。位置や色は、テーマのカスタマイザーで変えます。",
  "settings.thresholds.outMax": "この数以下は「在庫なし」",
  "settings.thresholds.inMin": "この数以上は「在庫あり」",
  "settings.status.inStock": "在庫あり",
  "settings.status.lowStock": "残りわずか",
  "settings.status.outOfStock": "在庫なし",
  "settings.quantity.label": "在庫数の前の言葉",
  "settings.quantity.before": "数の前に付ける文字",
  "settings.quantity.after": "数の後ろに付ける文字",
  "settings.messages.loading": "読み込み中",
  "settings.messages.empty": "在庫がないとき",
  "settings.messages.error": "読み込めなかったとき",
  "settings.notice.text": "注意書きの文",
  "settings.display.showLegend": "凡例を出す",
  "settings.display.showNotice": "注意書きを出す（文は「注意書き」で入力）",
  "settings.display.rowContent": "1 行に出すもの",
  "settings.display.separator": "区切りの文字（ロケーション名と在庫の間）",
  "settings.quantity.labelPlaceholder": "例: 在庫",
  "settings.labels.inStockPlaceholder": "例: 在庫あり",
  "settings.labels.lowStockPlaceholder": "例: 残りわずか",
  "settings.labels.outOfStockPlaceholder": "例: 在庫なし",
  "settings.notice.placeholder": "例: 在庫は店舗間で移動する場合があります。ご来店前に店舗へ在庫をご確認ください。",
  "settings.display.mode.symbol_only": "マークだけ（◯△✕）",
  "settings.display.mode.symbol_and_quantity": "マーク＋在庫数",
  "settings.display.mode.symbol_quantity_label": "マーク＋在庫数＋言葉",
  "settings.display.mode.quantity_only": "在庫数だけ",
  "settings.display.mode.quantity_label": "在庫数＋言葉",
  "settings.quantity.beforePlaceholder": "例: (",
  "settings.quantity.afterPlaceholder": "例: )",
};

test("日本語の表示は移す前と 1 文字も変わらない", () => {
  const t = createT("ja");
  for (const [key, text] of Object.entries(JA_FIXED)) assert.equal(t(key), text, key);
  assert.deepEqual(Object.keys(DICTIONARIES.ja).sort(), Object.keys(JA_FIXED).sort(), "ja.js と JA_FIXED のキーをそろえる");
});

test("言語の決め方（全アプリ共通 12/27）: 分からなければ ja・ja は ja・それ以外は en", () => {
  for (const raw of [null, undefined, "", "   ", 123, {}, "?", "日本語"]) {
    assert.equal(resolveLocale(raw), "ja", String(raw));
    assert.equal(hasLocale(raw), false, String(raw));
  }
  assert.equal(resolveLocale("ja"), "ja");
  assert.equal(resolveLocale("ja-JP"), "ja");
  assert.equal(resolveLocale(" JA "), "ja");
  assert.equal(resolveLocale("en"), "en");
  assert.equal(resolveLocale("en-US"), "en");
  assert.equal(resolveLocale("fr"), "en");
  assert.equal(resolveLocale("pt-BR"), "en");
  assert.equal(resolveLocale("en_US"), "en");
  assert.equal(resolveLocale("fr_CA"), "en");
  assert.equal(resolveLocale("ja_JP"), "ja");
  assert.equal(resolveLocale("jav"), "en", "jav（ジャワ語）は ja ではない");
  assert.equal(resolveLocale("japanese"), "ja", "読めない形は ja");
  assert.equal(hasLocale("fr"), true);
  assert.equal(hasLocale("en_US"), true);
});

test("言語のもとは URL の locale、無ければセッションのスタッフの言語だけ（⑥）", () => {
  assert.equal(localeSource({ urlLocale: "en", sessionLocale: "ja" }), "en");
  assert.equal(localeSource({ urlLocale: null, sessionLocale: "ja-JP" }), "ja-JP");
  assert.equal(localeSource({ urlLocale: "", sessionLocale: undefined }), null);
  assert.equal(resolveLocale(localeSource({ urlLocale: null, sessionLocale: null })), "ja");
});

test("App Bridge の言語（shopify.config.locale）で決めない・cookie に書かない（⑥）", () => {
  for (const file of ["app/routes/app.jsx", "app/i18n/index.js", "app/i18n/I18nContext.jsx"]) {
    const code = readFileSync(file, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.equal(/config\??\.locale/.test(code), false, file);
    assert.equal(/document\.cookie/.test(code), false, file);
  }
  const app = readFileSync("app/routes/app.jsx", "utf8");
  assert.match(app, /const \[locale\] = useState/, "言語は最初に決めた値を保つ");
});

test("英訳が無いキーは日本語を出す（半分だけ英語にならない）・差し込みは {{name}}", () => {
  const dicts = { ja: { a: "こんにちは {{name}} さん", b: "日本語" }, en: { a: "Hello {{ name }}" } };
  const t = createT("en", dicts);
  assert.equal(t("a", { name: "T" }), "Hello T");
  assert.equal(t("b"), "日本語");
  assert.equal(t("missing"), "missing");
  assert.equal(createT("ja", dicts)("a", {}), "こんにちは {{name}} さん");
  assert.equal(createT(null, dicts)("a", { name: "T" }), "こんにちは T さん");
});

test("en.js のキーはすべて ja.js にある", () => {
  for (const key of Object.keys(DICTIONARIES.en)) assert.ok(key in DICTIONARIES.ja, key);
});

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test("画面で使っている t(\"…\") のキーはすべて ja.js にある", () => {
  const files = walk("app").filter((f) => /\.(jsx|tsx|js)$/.test(f) && !f.includes(".test."));
  const used = new Set();
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/\bt\("([\w.]+)"/g)) used.add(m[1]);
  }
  assert.ok(used.size >= 4);
  for (const key of used) assert.ok(key in DICTIONARIES.ja, `${key} が ja.js に無い`);
});

// 辞書に移し終えた画面には、日本語の文字をじかに書かない（コメントは除く）
const MOVED_SCREENS = ["app/routes/app._index.jsx", "app/routes/app.settings.jsx"];

test("移し終えた画面に日本語の文がじかに残っていない", () => {
  for (const file of MOVED_SCREENS) {
    const lines = readFileSync(file, "utf8").split("\n");
    const left = lines.filter((line) => {
      const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "").replace(/\{\/\*.*?\*\/\}/g, "");
      if (/^\s*\*/.test(code)) return false;
      return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(code);
    });
    assert.deepEqual(left, [], file);
  }
});

test("サーバーから返す errorKey もすべて ja.js にある（画面で t(errorKey) にする）", () => {
  const files = walk("app").filter((f) => /\.(jsx|tsx|js)$/.test(f) && !f.includes(".test."));
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/errorKey: "([\w.]+)"/g)) assert.ok(m[1] in DICTIONARIES.ja, `${f}: ${m[1]}`);
  }
});

test("在庫表示設定で空欄のときの、商品ページ向けの既定の文は移す前と同じ", async () => {
  const { STOREFRONT_DEFAULT_TEXTS } = await import("../../app/utils/storefrontDefaultTexts.js");
  assert.deepEqual(STOREFRONT_DEFAULT_TEXTS, {
    quantityLabel: "在庫",
    labels: { inStock: "在庫あり", lowStock: "残りわずか", outOfStock: "在庫なし" },
    messages: {
      loading: "在庫を読み込み中...",
      empty: "現在、この商品の店舗在庫はありません。",
      error: "在庫情報の取得に失敗しました。時間をおいて再度お試しください。",
    },
  });
});
