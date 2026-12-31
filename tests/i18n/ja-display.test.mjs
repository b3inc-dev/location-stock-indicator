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
  "locations.error.loadShopOnSave": "お店の情報を読み取れませんでした。画面を開き直してから、もう一度保存してください。",
  "locations.error.shopify": "Shopify に保存できませんでした。",
  "locations.proOnly": "Pro プランでご利用いただけます",
  "locations.toast.saved": "保存しました",
  "locations.error.heading": "保存できませんでした",
  "locations.heading": "ロケーション設定",
  "locations.save": "保存",
  "locations.discard": "破棄",
  "locations.visibility.title": "表示するロケーション",
  "locations.sort.title": "並び順",
  "locations.link.title": "ロケーション名のリンク",
  "locations.list.title": "ロケーション一覧",
  "locations.region.title": "エリア",
  "locations.nearby.title": "近隣店舗",
  "locations.orderPick.title": "店舗受け取りボタン",
  "locations.visibility.description": "商品ページに出すロケーションの範囲と、名前の出し方を選びます。「アプリで選んだものだけ」は、下の一覧で「表示」にしたロケーションだけを出します。",
  "locations.sort.description": "商品ページの在庫の一覧の並べ方です。「一覧の順のまま」にすると、下の一覧で決めた順に並びます。",
  "locations.region.description": "エリアでまとめると、商品ページの在庫をここで作ったエリアごとに分けて出します。どのロケーションをどのエリアに入れるかは、下の一覧の「エリア」で選びます。",
  "locations.nearby.description": "オンにすると、在庫の一覧のいちばん上に「近隣店舗」を出します。お客様が位置情報を許可すると、いちばん近い店舗を出します。",
  "locations.orderPick.description": "オンにすると、ロケーションごとに「この店舗で受け取る」ボタンを出します。押すとカートに入ります。ボタンの見た目は、テーマのカスタマイザーで変えます。",
  "locations.link.description": "オンにすると、在庫の一覧のロケーション名をリンクにします。リンク先は、下の一覧の「リンク先」に入れたロケーションだけです。",
  "locations.list.description": "「表示」にしたロケーションを商品ページに出します。公開名が空のときは Shopify のロケーション名を出します。",
  "locations.option.all": "すべてのロケーション",
  "locations.option.online_only": "オンライン注文を出荷するロケーションだけ",
  "locations.option.custom_from_app": "アプリで選んだものだけ",
  "locations.option.none": "一覧の順のまま",
  "locations.option.location_name_asc": "ロケーション名の順（A→Z）",
  "locations.option.quantity_desc": "在庫数の多い順",
  "locations.option.quantity_asc": "在庫数の少ない順",
  "locations.option.in_stock_first": "在庫があるロケーションを先に",
  "locations.option.store_pickup_first": "店舗受け取りできるロケーションを先に",
  "locations.option.shipping_first": "配送できるロケーションを先に",
  "locations.option.local_delivery_first": "ローカルデリバリーできるロケーションを先に",
  "locations.region.none": "なし",
  "locations.note.1": "オフのときは Shopify のロケーション名を出します。一覧の公開名は消えずに残ります。",
  "locations.note.2": "一覧の「上部固定」で選んだロケーションは、いつもいちばん上に出ます。",
  "locations.note.3": "見出しの見た目は、テーマのカスタマイザーで変えます。",
  "locations.note.4": "エリアはまだありません。",
  "locations.note.5": "空欄のときは「近隣店舗」と出します。",
  "locations.note.6": "近隣店舗の下に並ぶ、ほかのロケーションの上に出す見出しです。空欄のときは見出しを出しません。本社・倉庫などは、下の一覧の「近隣から外す」をオンにします。",
  "locations.note.7": "お客様が近隣店舗を開いたときに出す文です。空欄のときは、薄い字で出ている文を出します。",
  "locations.note.8": "空欄のときは、薄い字で出ている文字を出します。",
  "locations.note.9": "「リンク先」が空のロケーションは、リンクになりません。",
  "locations.note.count": "「{{count}}」は点数に置き換わります（例: カートに追加しました（3点））。",
  "locations.visibility.label": "表示するロケーション",
  "locations.visibility.usePublicName": "公開名を使う",
  "locations.sort.label": "並べ方",
  "locations.region.add": "エリアを追加",
  "locations.region.enable": "エリアでまとめる",
  "locations.region.collapse": "エリアごとに折りたたむ",
  "locations.region.unsetHeading": "エリアが無いロケーションの見出し",
  "locations.nearby.enable": "近隣店舗を出す",
  "locations.nearby.heading": "近隣店舗の見出し",
  "locations.nearby.otherHeading": "ほかのロケーションの見出し",
  "locations.nearby.intro": "開く前の文",
  "locations.nearby.loading": "現在地を読んでいる間の文",
  "locations.nearby.unavailable": "現在地を使えないときの文",
  "locations.nearby.notFound": "近くに店舗が無いときの文",
  "locations.orderPick.enable": "「この店舗で受け取る」ボタンを出す",
  "locations.orderPick.buttonLabel": "ボタンの文字",
  "locations.orderPick.addingLabel": "カートに入れている間の文字",
  "locations.orderPick.addedLabel": "カートに入ったあとの文字",
  "locations.orderPick.outOfStockLabel": "在庫がないときの文字（ボタンの代わりに出す）",
  "locations.orderPick.modalTitle": "カートに入ったあとの窓の見出し",
  "locations.orderPick.modalBody": "カートに入ったあとの窓の文",
  "locations.orderPick.modalCart": "窓の「カートを見る」ボタンの文字",
  "locations.orderPick.modalContinue": "窓の「買い物を続ける」ボタンの文字",
  "locations.orderPick.redirect": "カートに入れたら、そのままチェックアウトへ進む",
  "locations.link.enable": "ロケーション名をリンクにする",
  "locations.col.pinned": "上部固定",
  "locations.col.unpin": "外す",
  "locations.col.name": "ロケーション名",
  "locations.col.publicName": "公開名",
  "locations.col.region": "エリア",
  "locations.col.sortOrder": "並び順",
  "locations.col.visible": "表示",
  "locations.col.excludeNearby": "近隣から外す",
  "locations.col.link": "リンク先",
  "locations.col.excludeNearbyHint": "本社・倉庫など、近隣店舗に出したくないロケーションでオンにします",
  "locations.col.linkHint": "「ロケーション名をリンクにする」がオンのとき、ここに入れた URL がリンク先になります",
  "locations.region.name": "エリア名",
  "locations.moveUp": "上へ",
  "locations.moveDown": "下へ",
  "locations.region.delete": "「{{name}}」を削除",
  "locations.aria.publicName": "{{name}}の公開名",
  "locations.aria.region": "{{name}}のエリア",
  "locations.aria.sortOrder": "{{name}}の並び順",
  "locations.aria.pin": "{{name}}を上部固定にする",
  "locations.aria.visible": "{{name}}を表示する",
  "locations.aria.excludeNearby": "{{name}}を近隣店舗から外す",
  "locations.aria.link": "{{name}}のリンク先",
  "locations.capability.shipping": "配送できる",
  "locations.capability.localDelivery": "ローカルデリバリーできる",
  "locations.capability.storePickup": "店舗受け取りできる",
  "locations.capability.separator": "・",
  "locations.proChangeHint": "Pro プランで変えられます",
  "locations.region.pinnedNote": "上部固定のロケーションは、エリアを選べません",
  "locations.on": "オン",
  "locations.nearby.otherHeadingPlaceholder": "例: 店舗一覧",
  "locations.orderPick.addingPlaceholder": "空欄のときは読み込み中のマークだけ",
  "locations.link.placeholder": "例: /pages/store-a または https://...",
  "analytics.heading": "分析",
  "analytics.locked.title": "分析は Pro プランで使えます",
  "analytics.locked.body": "エリアの表示や、近隣店舗・店舗受け取りボタンのクリックの数を見られます。Pro プランにすると使えます。",
  "analytics.locked.viewPlan": "料金プランを見る",
  "analytics.csv.date": "日付",
  "analytics.csv.areaDisplays": "エリア表示回数",
  "analytics.csv.nearbyClicks": "近隣店舗クリック数",
  "analytics.csv.orderPickClicks": "店舗受け取りボタンクリック数",
  "analytics.csv.total": "合計",
  "analytics.locationViews": "{{name}} 表示",
  "analytics.locationClicks": "{{name}} クリック",
  "analytics.csv.fileName": "分析_{{start}}_{{end}}.csv",
  "analytics.filter.title": "絞り込み",
  "analytics.filter.note": "期間とロケーションで絞り込みます。「近隣店舗のクリック」「店舗受け取りボタンのクリック」は、選んだロケーションの合計です。",
  "analytics.filter.period": "期間",
  "analytics.filter.start": "開始日",
  "analytics.filter.end": "終了日",
  "analytics.filter.rangeSeparator": "〜",
  "analytics.filter.locationsLabel": "ロケーション（いくつでも選べます）",
  "analytics.filter.locations": "ロケーション",
  "analytics.filter.all": "すべて",
  "analytics.daily.title": "日ごとの数",
  "analytics.daily.description": "{{count}} か所のロケーションの数です。",
  "analytics.daily.export": "CSV を書き出す",
  "analytics.daily.empty": "この期間の数はありません。",
  "analytics.col.date": "日付",
  "analytics.col.areaDisplays": "エリアの表示",
  "analytics.col.nearbyClicks": "近隣店舗のクリック",
  "analytics.col.orderPickClicks": "店舗受け取りボタンのクリック",
  "analytics.total": "合計",
  "plan.heading": "料金プラン",
  "plan.inhouse.title": "全機能をご利用いただけます",
  "plan.required.title": "料金プランの選択が必要です",
  "plan.dev.title": "開発ストアのため課金は発生しません",
  "plan.inhouse.body": "このアプリでは料金プランの選択はありません。",
  "plan.required.body": "プラン未選択の間は、商品ページのロケーション別在庫は表示されません。Lite または Pro を選択してください。",
  "plan.mismatch.title": "ロケーション数がプランと一致していません",
  "plan.mismatch.change": "Shopify でプランを変更する",
  "plan.mismatch.reload": "プラン変更後、このページを再読み込みしてください。",
  "plan.dev.body": "全機能をご利用いただけます。本番ストアでは下記の料金が適用されます。",
  "plan.features.all": "全てのプランで利用可能な機能",
  "plan.features.pro": "Pro プランで利用可能な機能",
  "plan.upgrade": "アップグレードして全機能を使う →",
  "plan.card.current": "このプランを利用中",
  "plan.card.choose": "このプランを選択する",
  "plan.mismatch.before": "現在のプランは",
  "plan.mismatch.max": "{{count}}ロケーション",
  "plan.mismatch.middle": "までです。ストアのロケーション数は",
  "plan.mismatch.after": "のため、プラン変更が必要です。変更が反映されるまで設定などの機能はご利用いただけません。",
  "plan.list.title": "料金プラン",
  "plan.list.locationsCount": "ロケーション数: {{count}}",
  "plan.lite.price": "$20/月",
  "plan.lite.detail": "10ロケーションまで。定額です。",
  "plan.lite.trial": "7日間無料",
  "plan.lite.summary": "基本の在庫表示・並び順・閾値・公開名・リンクなど。エリア・近隣店舗・店舗受け取り・分析は Pro でご利用いただけます。",
  "plan.pro.price": "$20/月〜",
  "plan.pro.detail": "$20 ＋ 1ロケーションあたり $2/月（ロケーション数に制限なし）",
  "plan.pro.trial": "14日間無料",
  "plan.pro.summary": "エリア設定・近隣店舗表示・店舗受け取りボタン・分析（管理画面）を含む全機能。",
  "plan.feature.stock.title": "在庫表示",
  "plan.feature.stock.description": "閾値（在庫なし/残りわずか/在庫あり）・在庫マーク・ラベル・メッセージの設定。",
  "plan.feature.sort.title": "並び順・上部固定",
  "plan.feature.sort.description": "ロケーションの並び順と、1件の上部固定ロケーションを設定。",
  "plan.feature.visibility.title": "ロケーション表示",
  "plan.feature.visibility.description": "表示ON/OFF・公開名・リンクURL の設定。",
  "plan.feature.region.title": "エリア設定",
  "plan.feature.region.description": "ロケーションをエリアでグルーピング・折りたたみ・未設定の見出し。",
  "plan.feature.nearby.title": "近隣店舗表示",
  "plan.feature.nearby.description": "近隣店舗を優先表示・その他ロケーションの見出し。",
  "plan.feature.orderPick.title": "店舗受け取り",
  "plan.feature.orderPick.description": "「この店舗で受け取る」ボタン・ラベル・リダイレクト・モーダル。",
  "plan.feature.analytics.title": "分析（管理画面）",
  "plan.feature.analytics.description": "エリア表示回数・近隣クリック・店舗受け取りクリックなどの分析。",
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
const MOVED_SCREENS = ["app/routes/app._index.jsx", "app/routes/app.settings.jsx", "app/routes/app.locations.jsx", "app/routes/app.analytics.jsx", "app/routes/app.plan.jsx"];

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

test("在庫表示設定・ロケーション設定で空欄のときの、商品ページ向けの既定の文は移す前と同じ", async () => {
  const { STOREFRONT_DEFAULT_TEXTS } = await import("../../app/utils/storefrontDefaultTexts.js");
  assert.deepEqual(STOREFRONT_DEFAULT_TEXTS, {
    quantityLabel: "在庫",
    labels: { inStock: "在庫あり", lowStock: "残りわずか", outOfStock: "在庫なし" },
    messages: {
      loading: "在庫を読み込み中...",
      empty: "現在、この商品の店舗在庫はありません。",
      error: "在庫情報の取得に失敗しました。時間をおいて再度お試しください。",
    },
    orderPick: {
      buttonLabel: "この店舗で受け取る",
      addedLabel: "追加しました",
      modalTitle: "カートに追加しました（{count}点）",
      modalBody: "チェックアウトページでお届け先を「受取」を選択して受取ご希望の店舗をご選択ください。",
      modalCartLabel: "カートを見る",
      modalContinueLabel: "買い物を続ける",
    },
    regionUnsetLabel: "その他",
    newRegionName: "新規グループ",
    nearby: {
      heading: "近隣店舗",
      introMessage: "位置情報をONに設定した後、ご利用いただけます。",
      loadingMessage: "位置情報を取得中...",
      unavailableMessage: "位置情報を利用できません。条件に該当する店舗が見つかりませんでした。",
      notFoundMessage: "条件に該当する店舗が見つかりませんでした。",
    },
  });
});
