# Location Stock Indicator 要件・実装メモ

## 1. データの流れ（サイト経路）

- **管理画面**で保存した内容は、ショップのメタフィールド `location_stock.config`（JSON）に保存される。
- **商品ページ**では、テーマの App Block が **App Proxy**（`/apps/location-stock?variant_id=xxx`）を呼び出す。
- App Proxy はメタフィールドを読み、在庫リスト（`stocks`）とグローバル設定（`config`）を JSON で返す。各 stock には在庫数・表示名に加え、並び順用の `hasShipping` / `hasLocalDelivery` / `storePickupEnabled`、近隣検索用の `excludeFromNearby`、およびロケーション名リンク用の `linkUrl` を付与する（`deliveryProfiles` と `Location.localPickupSettingsV2`、`config.locations` から取得）。
- テーマ拡張の **スニペット**（`location-stock-indicator.liquid`）が `config` と `stocks` を受け取り、表示・絞り込み・並び順を適用する。

---

## 2. 実装済み機能と経路の対応

### 2.1 閾値（在庫なし／残りわずか／在庫ありの境界）

| 項目 | 内容 |
|------|------|
| 設定場所 | **在庫表示設定**（一番上） |
| 保存 | `config.thresholds.outOfStockMax` / `config.thresholds.inStockMin` |
| App Proxy | `buildGlobalConfig` で `config.thresholds` を返す |
| サイト | スニペットが `appConfig.thresholds` で `settings.outOfStockMax` / `settings.inStockMin` を更新し、`getStatusSymbolAndLabel` で在庫あり／残りわずか／在庫なしを判定 |

**経路**: 在庫表示設定 → メタフィールド → App Proxy → config → スニペット ✅

---

### 2.2 ロケーション表示ルール

| 項目 | 内容 |
|------|------|
| 設定場所 | **ロケーション設定**（ロケーション一覧の「表示」チェックと「公開名」） |
| 保存 | `config.locations` 配列（各要素: `locationId`, `enabled`, `publicName`, `sortOrder`, `regionGroupId`, `excludeFromNearby`, `linkUrl`） |
| 表示ルール | 「チェックが入っているロケーションだけ表示」「公開名があれば公開名、なければロケーション名」 |
| App Proxy | `applyConfigToStocks` で `displayName`（公開名 or ロケーション名）、`fromConfig`、`enabled` を付与。`config.locations.mode` は `buildGlobalConfig` で `config.locations` に含めて返す |
| サイト | スニペットの `filterLocations` で `locationsMode` に応じて絞り込み。`custom_from_app` のときは `fromConfig === true` のみ表示 |

**経路**: ロケーション設定 → メタフィールド → App Proxy（stocks + config.locations） → スニペット ✅

---

### 2.3 並び順・上部固定

| 項目 | 内容 |
|------|------|
| 設定場所 | **ロケーション設定**（並び順セクション ＋ ロケーション一覧の「上部固定」列で 1 件だけラジオ選択） |
| 保存 | `config.sort.mode`（none / location_name_asc / quantity_desc / quantity_asc / in_stock_first / store_pickup_first / shipping_first / local_delivery_first）、`config.pinnedLocationId` |
| App Proxy | `buildGlobalConfig` で `config.sort` と `config.pinnedLocationId` を返す |
| サイト | スニペットが `settings.sortBy` と `settings.pinnedLocationId` を更新。`sortLocations` で上部固定ロケーションを先頭にし、残りを `sortBy` でソート |

**経路**: ロケーション設定 → メタフィールド → App Proxy → config → スニペット ✅

**補足（実装済み）**: App Proxy で各 stock に `hasShipping` / `hasLocalDelivery` / `storePickupEnabled` を付与（`deliveryProfiles` と `Location.localPickupSettingsV2` から取得）。スニペットの `sortLocations` で `location_name_asc` / `quantity_desc` / `quantity_asc` / **上部固定** に加え、`in_stock_first` / `store_pickup_first` / `shipping_first` / `local_delivery_first` の 4 種のソート分岐を実装済み。

---

### 2.4 近隣店舗表示からの除外

| 項目 | 内容 |
|------|------|
| 設定場所 | **ロケーション設定**（ロケーション一覧の「近隣除外」列、表示の右） |
| 保存 | `config.locations[].excludeFromNearby`（boolean） |
| App Proxy | `applyConfigToStocks` で各 stock に `excludeFromNearby` を付与 |
| サイト | スニペットの近隣店舗アコーディオンで、`excludeFromNearby === true` のロケーションを近隣検索・表示対象から除外 |

**経路**: ロケーション設定 → メタフィールド → App Proxy（stocks） → スニペット ✅

---

### 2.5 ロケーション名のリンク設定

| 項目 | 内容 |
|------|------|
| 設定場所 | **ロケーション設定**（「ロケーション名のリンク設定」カード：リンクを表示するチェック ＋ ロケーション一覧の「リンクURL」列） |
| 保存 | `config.future.showLocationLinks`（boolean）、`config.locations[].linkUrl`（string、行ごと） |
| 表示ルール | 「リンクを表示する」が ON のとき、`linkUrl` が入力されているロケーションのみロケーション名をリンク表示。空欄はリンクなし。「リンクを表示する」が OFF のときはすべてテキスト表示（後方互換で `config.click.action` の open_map / open_url は利用可能）。 |
| App Proxy | `buildGlobalConfig` で `config.future.showLocationLinks` を返す。`applyConfigToStocks` で各 stock に `linkUrl` を付与。 |
| サイト | スニペットの `applyClickAction` で、`showLocationLinks` かつ `location.linkUrl` が空でないときのみリンクを描画。 |

**経路**: ロケーション設定 → メタフィールド → App Proxy（config.future + stocks.linkUrl） → スニペット ✅

---

### 2.6 在庫表示設定のその他

- **在庫マーク**（◯△✕）、**在庫数ラベル・前後の文字**、**ステータスラベル**、**メッセージ文言**、**注意書き**  
  → いずれもメタフィールド → `buildGlobalConfig` → スニペットで `appConfig` から `settings` に反映。  
- **ロケーション名のクリック・リンク**はロケーション設定で行う（「リンクを表示する」一括 ＋ 行ごと「リンクURL」）。在庫表示設定にはクリック設定の項目はない。
- **並び順**はロケーション設定に集約してあり、在庫表示設定には並び順の項目はない。

---

### 2.7 店舗受け取りボタン・モーダル・Sold Out・カート連携

| 項目 | 内容 |
|------|------|
| 設定場所 | **ロケーション設定**（店舗受取設定：ボタン表示・ラベル・リダイレクト、追加中/追加しました/Sold Out の文言、モーダルタイトル・本文） |
| 保存 | `config.future.showOrderPickButton` / `orderPickButtonLabel` / `orderPickRedirectToCheckout` / `orderPickAddingLabel` / `orderPickAddedLabel` / `orderPickOutOfStockLabel` / `orderPickModalTitle` / `orderPickModalBody` / `orderPickModalCartLabel` / `orderPickModalContinueLabel` |
| App Proxy | `buildGlobalConfig` で `config.future` に上記を返す。各 stock に `storePickupEnabled` を付与（`Location.localPickupSettingsV2` から）。 |
| サイト | スニペットで `storePickupEnabled === true` かつ在庫ありの行にのみボタン表示。在庫なしかつ受け取り可能な行は「Sold Out」表示（文言は管理画面で変更可）。ボタンクリックでカート追加 → リダイレクト ON なら `/checkout`、OFF ならモーダル表示＋`cart:refresh` / `location-stock:cart-added` 発火。ボタンデザイン・列幅・配置はテーマスキーマで設定。 |

**経路**: ロケーション設定（店舗受取設定）→ メタフィールド → App Proxy → config.future → スニペット ✅

**補足**: ボタン幅の統一（`normalizeButtonWidths`）、テーブル列幅のモバイル調整（`adjustTableColumnWidthsForMobile`）、モーダル・イベントの詳細は `docs/STORE_PICKUP_BUTTON.md` と `docs/THEME_CART_INTEGRATION.md` を参照。

---

## 3. 管理画面の構成

- **ホーム**（`app._index.jsx`）  
  **現在の料金プラン**・**ロケーション数**のサマリーカード（POS Stock 同様）。**1. ロケーション設定**（StepCard）、**「配送対応」「ローカルデリバリー対応」について**（案内カード：配送プロファイルの説明と「配送設定を開く」ボタン・別タブで Shopify の配送設定を開く）、**2. 在庫表示設定**（StepCard）。公開アプリ時はプラン未選択時「料金プランを選択する」、Lite 時「アップグレードして全機能を使いましょう」のリンクを表示。カスタム・開発ストア時は「全機能をご利用いただけます」「開発ストアのため課金は発生しません」を表示。
- **ナビ**（`app.jsx`）  
  ロケーション設定・在庫表示設定・分析・**料金プラン**（公開アプリ時のみ表示）。「ホーム」リンクはなし。アプリを開いたときの初期表示は `/app`（ホーム）。`shopPlan` を loader で取得し Outlet context に渡す。Lite でロケーション数が 10 を超えるときは `locationPlanMismatch` によりホーム・料金プラン以外へアクセスすると `/app/plan` にリダイレクト。
- **料金プラン**（`app.plan.jsx`）  
  Lite / Pro の説明・プラン選択・プラン別機能の紹介。カスタムアプリ時は「全機能をご利用いただけます」のみ表示。公開アプリ時はプラン不一致バナー・開発ストア案内・プランカード・「全てのプランで利用可能な機能」「Pro プランで利用可能な機能」を表示。「このプランを選択する」で Shopify のプラン選択ページ（App Pricing）へ `_top` で移る（13.2）。設計・詳細は `docs/PLAN_SETTINGS_DESIGN.md`。
- **在庫表示設定**（`app.settings.jsx`）  
  閾値（一番上）、在庫マーク、在庫数テキスト、ステータスラベル、メッセージ、注意書きのみ。並び順・クリック設定はなし（ロケーション名のリンクはロケーション設定で行う）。
- **ロケーション設定**（`app.locations.jsx`）  
  **並び順**（セレクト）、**エリア/近隣店舗のデザイン（Proプラン）**（エリアでグルーピング・折りたたみ・未設定の見出し・グループ一覧。タイトル横に Pro バッジ。Lite 時は表示したままグレーアウト・編集不可）、**近隣店舗表示設定（Proプラン）**（同様に Pro バッジ・Lite 時グレーアウト）、**店舗受け取りボタン（Proプラン）**（同様）、**ロケーション名のリンク設定**、**ロケーション一覧**テーブル（ロケーション名・公開名・**エリア**・並び順・上部固定・表示・**近隣除外**・リンクURL）。Lite 時はエリア・近隣除外列は表示のみ（編集不可・保存時も送信しない）。Pro セクションの保存時、Lite のときは Pro 専用項目を OFF で送る。配送対応／ローカルデリバリー対応／店舗受け取り対応は API から行ごとに表示。テーブルは幅が足りない場合に横スクロール可能。**エリア/近隣店舗・ボタンのデザイン**はテーマのカスタマイザーで設定。

---

### 3.1 テーマブロック（Location stock indicator）のスキーマ

- **場所**: `extensions/location-stock-theme/blocks/location-stock-indicator.liquid` の `{% schema %}`。
- **整理方針**: カスタマイザーで見やすいよう、**タイトルとレイアウト**／**凡例・注意書き・行・枠線・色**／**エリア/近隣店舗のデザイン**／**店舗受け取りボタンのデザイン** のグループに分けてある（`header` / `paragraph` で区切り）。エリア見出しと近隣店舗見出しは同一のスタイル（背景・文字色・文字サイズ・余白・配置）を共有し、折りたたみマークは見出しの文字色を継承する。
- **Shopify の制限（Theme App Extension のブロック）**:
  - **interactive な設定**: 値の入力があるもの（text, select, range, color, checkbox, textarea など）は **1 ブロックあたり最大 25 個** という公式制限がある。
  - **non-interactive**: 見出し・説明文（`header`, `paragraph`）は **最大 6 個**。
  - 本ブロックは main（2026-12-10、`f471b3a` 以降）時点で、設定 28 個のうち **interactive が 24 個**、non-interactive が 4 個（`header` 3 個・`paragraph` 1 個）。25 の範囲内に収まっている（以前の「約 41 個で超過」という記述は実際と合っていなかった）。
  - PR #117（App Proxy の URL の設定 `app_proxy_path` を足す）が入ると、interactive は **25 個で上限ちょうど**になる。
- **項目をこれ以上増やす場合**:
  - **余裕**: main では残り 1 個。#117 が入ったあとは **もう足せない**。新しく足すときは、先に下の対策で減らすか、アプリ側（管理画面）に移す。
  - **増やしたいときの対策**: ① 使っていない設定を削除する ② 複数の色を「プリセット」1本にまとめる ③ 一部をアプリの「在庫表示設定」や「ロケーション設定」に移し、テーマ側では参照だけにする。
  - **non-interactive**: 現在は header 3 個 + paragraph 1 個 = 4 個で、上限 6 個まで残り 2 個。

---

### 3.2 スキーマ vs 管理画面：何をどちらに配置するか

実装前に「どの項目をテーマのスキーマに置き、どの項目を管理画面に置くか」を整理するためのルールと一覧。  
**ジャンル（カテゴリ）** と **指定方法**（テーマのみ／アプリのみ／テーマ初期値→アプリで上書き）の統一定義は `docs/SNIPPET_SETTINGS_REFERENCE.md` を参照。

#### 配置の考え方

| 置き場所 | 向いている内容 | 理由 |
|----------|----------------|------|
| **テーマ（スキーマ）** | 見た目・レイアウト・ブロックの「どう見せるか」 | テーマごと・ページごとに変えたい。デザイナーや店舗がカスタマイザーで触る。色・余白・フォント・配置・表示形式など。 |
| **管理画面（在庫表示設定）** | 在庫の「意味」・文言・ルールの一元管理 | 全商品で共通。「在庫なし」の境界値、マークの文字、ラベル・メッセージ・注意書きの文言など。ロケーション名のリンクはロケーション設定で行う。 |
| **管理画面（ロケーション設定）** | どのロケーションをどう並べるか・機能のON/OFF | データに近い。並び順、エリアグループ、近隣店舗の表示、店舗受け取りのON/OFF・ボタン文言・リダイレクト、**ロケーション名のリンク（表示ON/OFF 一括・行ごとURL）**、ロケーション一覧の公開名・表示・近隣除外・リンクURLなど。 |

- **文言（テキスト）** → 基本的に管理画面。テーマには「表示するかどうか」「位置・色」だけ置く。
- **色・余白・フォント・レイアウト** → テーマ。テーマごとに変えたいため。
- **ON/OFF・並び順・どのロケーションを出すか** → 管理画面。

---

#### 現在のスキーマ（テーマブロック）の項目一覧

※ ジャンル（layout / appearance / row_display / component_style）との対応は `docs/SNIPPET_SETTINGS_REFERENCE.md` を参照。

| グループ（カスタマイザー上の見出し） | 項目（id または label の要約） |
|--------------------------------------|--------------------------------|
| タイトルとレイアウト | タイトル、タイトルの揃え、タイトル下マージン、タイトルの色、レイアウト（表/リスト/2行）、ロケーション名の揃え、在庫表示の揃え、文字サイズ、上マージン、下マージン、最大幅、ブロック全体の配置 |
| 凡例・注意書き・行・枠線・色 | 凡例を表示、凡例の位置・揃え・色、注意書きを表示（文言はアプリ）、注意書きの位置・揃え・間隔・色、リスト区切り文字、行内の表示内容、行の上下余白・左右余白、ロケーション列の幅、枠線スタイル・太さ・色、ステータス色、在庫あり/残りわずか/在庫なしマークの色、エリア/近隣の折りたたみ開閉マーク |
| エリア/近隣店舗のデザイン | 配置（左・中央・右）、背景色・文字色・文字サイズ・余白（エリア見出し・近隣店舗見出しの両方に適用。折りたたみマークは文字色を継承） |
| 店舗受け取りボタンのデザイン | ボタン種類（7種）、背景色・文字色・文字サイズ・余白、テーブル時の列幅・ロケーション列幅、ボタン位置 |
| その他 | 追加CSS |

※ マークの「文字」（◯△✕）は管理画面で設定。スキーマにはマークの「色」のみ。

---

#### 現在の管理画面の項目一覧

| 画面 | 項目の要約 |
|------|------------|
| **在庫表示設定** | 閾値（在庫なし/在庫ありの境界）、在庫マーク（◯△✕の文字）、在庫数ラベル・前後の文字、ステータスラベル（在庫あり/残りわずか/在庫なしの文言）、メッセージ文言（読み込み中・在庫なし・エラー）、注意書きの文言 |
| **ロケーション設定** | 並び順、上部固定ロケーション、エリア設定（グルーピングON/OFF、折りたたみON/OFF、未設定の見出し、グループ一覧）、近隣店舗を表示、その他ロケーションの見出し、店舗受け取りボタン表示・ボタンラベル・チェックアウトへリダイレクト、**追加中/追加しました/Sold Out の文言**、**カート追加後モーダルのタイトル・本文**、**ロケーション名のリンク設定**（リンクを表示する一括チェック、行ごとリンクURL）、ロケーション一覧（公開名・エリア・並び順・上部固定・表示・近隣除外・**リンクURL**） |

※ エリア見出し・店舗受け取りボタンの「デザイン」（色・余白など）は管理画面にはなく、テーマのスキーマで設定。

---

#### 何をどちらに配置するか（整理ルール）

| 内容 | 配置 | 備考 |
|------|------|------|
| ブロックのタイトル・レイアウト種別・揃え・余白・最大幅 | **スキーマ** | テーマごとの見た目 |
| 凡例・注意書きの「表示するか」「位置・揃え・色」 | **スキーマ** | 見た目 |
| 注意書き・メッセージの「文言」 | **管理画面（在庫表示設定）** | 文言は一元管理 |
| 閾値・在庫マークの文字・ラベル | **管理画面（在庫表示設定）** | ルール・文言 |
| マークの「色」 | **スキーマ** | テーマごとの色 |
| 行の表示内容・区切り・枠線・エリア折りたたみマーク | **スキーマ** | 表示形式・見た目 |
| 並び順・エリア・近隣・店舗受け取りのON/OFF・ボタン文言・**ロケーション名のリンク（表示ON/OFF・行ごとURL）**・その他見出し | **管理画面（ロケーション設定）** | データ・機能 |
| エリア見出し・店舗受け取りボタンのデザイン（色・余白・フォント） | **スキーマ** | 見た目（管理画面には置かない） |
| 追加CSS | **スキーマ** | テーマ固有の上書き |

**指定方法の用語**: 上記の「配置」は、`docs/SNIPPET_SETTINGS_REFERENCE.md` の **指定方法**（テーマのみ／アプリのみ／テーマ初期値→アプリで上書き）に合わせて統一する。

**新規で項目を増やすとき**  
- 「全店舗で共通のルール・文言」→ 管理画面（指定方法＝アプリのみ）  
- 「テーマやページごとに変えたい見た目・レイアウト」→ スキーマ（指定方法＝テーマのみ。ただし interactive 25 個の制限に注意）

---

### 3.3 公式スキーマ制限内で「ブロックごとのデザイン・表示の出し分け」を実現する整理案

ブロックごとにデザインを切り替えたり表示内容を出し分けたりしつつ、**interactive 25 個・non-interactive 6 個**に収めるための方針。

#### 方針：プリセットでまとめる

個別の色・余白・チェックボックスを多く並べるとすぐ 25 を超えるため、**「デザインプリセット」と「表示プリセット」の 2 本の select** でまとめる。

| プリセット | 役割 | スキーマ | スニペット側の扱い |
|------------|------|----------|--------------------|
| **デザインプリセット** | ブロックごとの見た目の切り替え | 1 個の select（例: ミニマル / スタンダード / アクセント / ダーク） | 値に応じて「色・余白・枠線・フォント」のセットを 1 つのスタイルとして適用（CSS 変数やクラスで実装） |
| **表示プリセット** | 凡例・注意書き・行の表示内容の出し分け | 1 個の select（例: コンパクト / 標準 / 詳細） | 値に応じて show_legend, show_notice, row_content_mode, 凡例位置 などを固定したセットで適用 |

- デザインの「細かい色・余白」はスキーマには持たず、**プリセットごとにスニペット（または CSS）側で定義**する。
- 表示の「凡例 ON/OFF・注意書き ON/OFF・行の表示内容」も、**表示プリセットの値からスニペット側で決定**する。

これで、現在 40 個以上ある interactive の多くを「プリセット 2 個」に置き換え、残りを「どうしてもブロックごとに変えたい項目」だけに絞る。

---

#### 制限内に収めたスキーマ案（25 interactive 以内・6 non-interactive 以内）

**interactive（25 個を超えないようにする）**

| # | 項目（id 例） | 内容 | 備考 |
|---|----------------|------|------|
| 1 | heading_text | タイトル文言 | 空で非表示 |
| 2 | heading_align | タイトルの揃え | 左/中央/右 |
| 3 | layout_type | レイアウト | 表/リスト/2行 |
| 4 | **design_preset** | **デザインプリセット** | ミニマル/スタンダード/アクセント/ダーク など。色・余白・枠線・エリア見出し・ボタンスタイルを一括切り替え |
| 5 | **display_preset** | **表示プリセット** | コンパクト/標準/詳細 など。凡例・注意書き・行の表示内容を一括切り替え |
| 6 | content_width | 最大幅 or 幅プリセット | range 1 個か、select（狭い/標準/広い/100%）で 1 個にまとめる |
| 7 | content_align | ブロック全体の配置 | 左/中央/右 |
| 8 | margin_top | 上マージン | ブロック余白 |
| 9 | margin_bottom | 下マージン | ブロック余白 |
| 10 | accordion_icon | エリア折りたたみの開閉マーク | 三角/山括弧/プラスマイナス/矢印 |
| 11 | custom_css | 追加CSS | テーマ固有の上書き |

上記で **11 個**。必要に応じて次のいずれかを**追加**する（合計 25 以内に収める）:

- タイトル色（1 個）… プリセットで足りなければ「タイトルの色だけ上書き」用に 1 個
- 文字サイズ（1 個）
- リスト区切り文字（1 個）

**non-interactive（6 個以内）**

- header: タイトルとレイアウト / デザイン・表示のプリセット / 余白・その他 / エリア見出しについて（説明） / 店舗受け取りボタンについて（説明） → 合計 5 個（header 3 + paragraph 2 なら 5。header を 4 + paragraph 2 で 6 でも可）
- エリア見出し・店舗受け取りボタンの「詳細はデザインプリセットで変わります」など 1 つの paragraph にまとめれば、header 4 + paragraph 1 で 5 個にもできる

---

#### プリセットの中身の定義例（スニペット側で持つ）

**デザインプリセット**（値 → 適用するスタイルのイメージ）

| 値 | 説明 | 含むもの（例） |
|----|------|----------------|
| minimal | ミニマル | 枠線なし・余白小さめ・ Neutral 系の色・エリア見出しは薄いグレー・ボタンは控えめ |
| standard | スタンダード | 行ごと枠線・余白標準・現在の default に近い |
| accent | アクセント | テーマのアクセント色を効かせる・ボタン・見出しを強調 |
| dark | ダーク | 背景ダーク・文字ライト・ボタンはライト |

※ 各プリセットに対応する「色・余白・枠線・フォントサイズ」のセットを、スニペット内の JS または CSS（data-attribute 付与）で定義する。

**表示プリセット**（値 → 表示内容の組み合わせ）

| 値 | 説明 | 含むもの（例） |
|----|------|----------------|
| compact | コンパクト | 凡例 OFF、注意書き OFF、行は「マーク＋在庫数」のみ、区切りは短め |
| standard | 標準 | 凡例 ON（下）、注意書きは管理画面で ON なら表示、行は「マーク＋在庫数」、区切り「： 」 |
| detailed | 詳細 | 凡例 ON（下）、注意書き ON、行は「マーク＋在庫数＋ラベル」、余白やや広め |

※ show_legend, legend_position, show_notice, row_content_mode, list_separator などを、**表示プリセットの値からスニペット側で決定**する。

---

#### 現行スキーマから「外す」項目（プリセットに含める）

以下はスキーマからは**削除**し、**デザインプリセット or 表示プリセットの値に応じてスニペット側で固定**する。

- **デザインプリセットに吸収**: タイトル下マージン、タイトル色、文字サイズ、凡例の位置・揃え・色、注意書きの位置・揃え・間隔・色、行の上下余白・左右余白、ロケーション列幅、枠線スタイル・太さ・色、ステータス色、在庫あり/残りわずか/在庫なしマークの色、エリア見出しの背景色・文字色・文字サイズ・太さ・余白、店舗受け取りボタンの背景色・文字色・角丸・余白・文字サイズ
- **表示プリセットに吸収**: 凡例を表示する、注意書きを表示する、行内の表示内容、リスト区切り文字（または「標準」だけ 1 個スキーマに残す）

※ 「この 1 つだけはブロックごとに変えたい」という強い要望があれば、その 1 項目だけスキーマに残し、他はプリセットに吸収する。

---

#### 実装時の流れ

1. **スキーマ**: `design_preset` と `display_preset` の 2 本の select を追加し、上記の一覧に従い「プリセットに吸収する項目」を削除。interactive が 25 以内・non-interactive が 6 以内になるようにする。
2. **スニペット**:  
   - `block.settings.design_preset` に応じて、ルート要素に `data-design="minimal"` のような属性を付与し、CSS でプリセット別スタイルを適用。  
   - `block.settings.display_preset` に応じて、`show_legend` / `show_notice` / `row_content_mode` などをスニペット内で設定し、表示内容を出し分ける。
3. **後方互換**: 既存テーマで「プリセット未設定」の場合は、`standard` 相当（現在の見た目・表示に近いセット）をデフォルトにする。

---

#### まとめ

| 目的 | やり方 |
|------|--------|
| ブロックごとのデザイン切り替え | **デザインプリセット** 1 本の select。値に応じてスニペット側で色・余白・枠線・エリア見出し・ボタンなどをまとめて切り替え。 |
| ブロックごとの表示内容の出し分け | **表示プリセット** 1 本の select。値に応じてスニペット側で凡例・注意書き・行の表示内容をまとめて切り替え。 |
| 公式制限内に収める | 上記 2 つで多くの項目をプリセットに集約し、スキーマに残すのは「タイトル・レイアウト・幅・余白・アコーディオンマーク・追加CSS」など**10 個前後**に抑える。 |

この整理にすれば、**ブロックごとにデザインと表示内容を切り替えつつ、Shopify の公式スキーマ項目数内で実装**できる。

---

## 4. エラーログ

- App Proxy 内で `logAppProxyError(shop, variantId, code, message, err)` を呼び出し、エラー時にショップ・variant_id・コード・メッセージを JSON で `console.error` する。
- 管理画面の `deliveryProfiles` 取得失敗時は `[location-stock]` プレフィックスでワーニングを出力。

---

## 5. スコープ・API

- **read_shipping**: 配送プロファイル（`deliveryProfiles`）と `Location.localPickupSettingsV2` の取得に使用。未付与だと配送対応・ローカルデリバリー対応は取得されない。本アプリでは `read_shipping` をスコープに含めている。
- 店舗受け取り対応は `Location.localPickupSettingsV2` の有無で判定。
- **配送対応・ローカルデリバリー対応の判定**: `deliveryProfiles` の `profileLocationGroups` → `locationGroup.locations` と `locationGroupZones`（`zone.name` および `methodDefinitions` の名前）からロケーション単位でフラグを構築。ローカルデリバリーは API に methodType がないため、**ゾーン名・配送方法名**で判定（`isLocalDeliveryMethodName`）。キーワード例: `local` / `ローカル` / `local delivery` / `当日` / `近距離` / `半径` / `地域配達` など。ロケーションが配送プロファイルのロケーショングループに割り当てられていないと表示されないため、ホームの案内カードから「配送設定を開く」で Shopify の設定へ誘導している。

---

## 6. デバッグ・運用

- **配送プロファイルのデバッグ**: ロケーション設定ページを `?debug=delivery` 付きで開くと、サーバーログに `[location-stock] deliveryProfiles:`（プロファイル数・グループ数）、各グループのゾーン名・ロケーション ID、`deliveryFlags map` が出力される。ローカルデリバリーが表示されない場合は、該当ロケーションがプロファイルに含まれているか・ゾーン名がキーワードに合っているかを確認する。
- **API の edges/nodes**: `locationGroupZones`・`methodDefinitions`・`locationGroup.locations` は、接続型で `nodes` のない場合は `edges` から取り出すフォールバックを実装済み。

---

## 7. 参照ドキュメント

- **Lite / Pro プラン設計（料金・機能制御・実装方針）**: `docs/PLAN_SETTINGS_DESIGN.md`
- **スキーマ・設定の定義（種類統一・ボタン・項目数）**: `docs/SCHEMA_AND_SETTINGS_DEFINITION.md`（ボタンは種類で選択、間隔・文字サイズは select で統一、スニペットの区切り・項目数・管理画面の項目一覧）
- **設定の振り分け（在庫表示設定 vs カスタマイザー）**: `docs/SETTINGS_SPLIT_SUMMARY.md`（実装前の整理：管理画面の在庫表示設定にまとめるものと、カスタマイザーで見て調整するものの一覧）
- **スニペット設定のジャンル・指定方法の統一一覧**: `docs/SNIPPET_SETTINGS_REFERENCE.md`（スニペットが参照する設定のカテゴリ分けと「テーマのみ／アプリのみ／テーマ→アプリ上書き」の定義）
- 並び順の詳細: `docs/SORT_ORDER_REQUIREMENTS.md`
- 管理画面 UI ルール: ワークスペース直下 `docs/ADMIN_UI_DESIGN_RULES.md`
- デプロイ確認・スコープ・ローカルデリバリーのトラブルシュート: `docs/DEPLOY_AND_SCOPES.md`
- 店舗受け取りボタンの挙動と Shopify の流れ: `docs/STORE_PICKUP_BUTTON.md`
- テーマ側のカート連携（`cart:refresh` / `location-stock:cart-added` のリッスン方法）: `docs/THEME_CART_INTEGRATION.md`
- 公開用・自社用の toml と Render の対応・それぞれにデプロイする手順: `docs/APP_AND_RENDER_CONFIG.md`
- コミット後のプッシュ・デプロイの流れ: `docs/DEPLOY_STEPS.md`

---

## 8. バックエンド安定化（実装済み）

- **目的**: App Proxy の `missing_admin_client` 等のエラーを減らし、発生時にも原因を特定しやすくする。
- **対応内容**（実装済み）:
  - **環境変数の整備**: デプロイ先（例: Render）で必要な環境変数（`SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SCOPES` など）の確認手順を `docs/DEPLOY_AND_SCOPES.md` の「6. バックエンドの環境変数」に記載。公開用・自社用で別 Render を使う場合の注意も `docs/APP_AND_RENDER_CONFIG.md` に記載。
  - **エラーログの整理**: App Proxy で `logAppProxyError(shop, variantId, code, message, err)` を呼び出し JSON で `console.error`。管理画面では `[location-stock]` プレフィックスでショップ・ルート・操作内容をログに含める。

---

## 9. config.future の拡張（実装済み）

- **目的**: メタフィールドの `config.future` に定義済みのフラグを、スニペット側で解釈し、表示や動線に反映する。
- **保存**: `buildGlobalConfig` で `config.future` を返す。管理画面の**ロケーション設定**で、エリア設定・近隣店舗表示設定・店舗受取設定からメタフィールドの `config.future` を更新する。
- **実装済みのフラグと挙動**:

| フラグ | 意味 | スニペット側の挙動（実装済み） |
|--------|------|-----------------------------------|
| `groupByRegion` | ロケーションをエリア単位でグルーピングする | `config.regionGroups` と各 stock の `regionKey`（ロケーションの住所または管理画面で割り当てたエリア）でグルーピング。エリア未設定は `regionUnsetLabel`（デフォルト「その他」）で表示。 |
| `regionAccordionEnabled` | エリアごとに折りたたみ表示にする | `groupByRegion` が有効なとき、各地域をアコーディオンで表示。 |
| `regionUnsetLabel` | エリア未設定のロケーションをまとめる見出し文言 | デフォルト「その他」。管理画面のエリア設定で変更可能。 |
| `nearbyFirstEnabled` | 近隣店舗を優先表示する | 一覧最上部に「近隣店舗」アコーディオンを表示。クリックで位置情報取得し、一番近い店舗を表示。`excludeFromNearby` が true のロケーションは近隣検索から除外。 |
| `nearbyOtherCollapsible` | 近隣以外の店舗を折りたたみで表示する | 対応済み（「その他の店舗」で折りたたみ）。 |
| `nearbyHeading` | 近隣店舗アコーディオンの見出し | 商品ページで表示する「近隣店舗」の見出し文言。未入力の場合は「近隣店舗」と表示。 |
| `nearbyOtherHeading` | 近隣店舗の下の「その他」ロケーション一覧の見出し | 近隣店舗を表示にしたとき、その下に並ぶその他ロケーションの直前に表示する見出し。**入力があった場合のみ**見出しを表示し、未入力の場合は見出し行は表示せずロケーション一覧のみ。エリア未設定時に便利。 |
| `nearbyIntroMessage` | 近隣店舗を開く前の文 | 未入力の場合は「位置情報をONに設定した後、ご利用いただけます。」。管理画面で変更可能。HTML は字として表示。 |
| `nearbyLoadingMessage` | 現在地を読んでいる間の文 | 未入力の場合は「位置情報を取得中...」。管理画面で変更可能。 |
| `nearbyUnavailableMessage` | 現在地を使えないときの文 | ブラウザが位置情報に対応していない・許可されない・時間切れのとき。未入力の場合は「位置情報を利用できません。条件に該当する店舗が見つかりませんでした。」。管理画面で変更可能。 |
| `nearbyNotFoundMessage` | 近くに店舗が無いときの文 | 近隣検索の対象が 0 件のとき。未入力の場合は「条件に該当する店舗が見つかりませんでした。」。管理画面で変更可能。 |
| `showOrderPickButton` | 「この店舗で受け取る」ボタンを表示する | 行ごとに店舗受け取り用ボタンを表示。**受け取り可能な店舗（`storePickupEnabled === true`）の行にのみ**ボタンが表示され、それ以外の行ではボタンは出さない。 |
| `orderPickButtonLabel` | 上記ボタンのラベル文言 | ボタンに表示するテキスト。管理画面の店舗受取設定で変更可能。 |
| `orderPickRedirectToCheckout` | ボタンタップ後にチェックアウトへリダイレクトする | true のとき、カートに追加したあと `/checkout` へリダイレクト。false のときはカートに追加のみ。 |
| `orderPickAddingLabel` | カート追加中のボタン表示文言 | 空欄のときはローディングスピナーのみ。管理画面の店舗受取設定で変更可能。 |
| `orderPickAddedLabel` | カート追加完了時のボタン表示文言 | デフォルト「追加しました」。管理画面で変更可能。 |
| `orderPickOutOfStockLabel` | 在庫なし・受け取り可能店舗の表示文言 | デフォルト「Sold Out」。ボタン風のグレーアウト表示。管理画面で変更可能。 |
| `orderPickModalTitle` | カート追加後モーダルのタイトル | `{count}` で追加点数を差し替え可能。管理画面で変更可能。 |
| `orderPickModalBody` | カート追加後モーダルの本文 | 受取手順などの説明文。管理画面で変更可能。 |
| `orderPickModalCartLabel` | カート追加後モーダルの「カートを見る」ボタンの文字 | 未入力の場合は「カートを見る」。管理画面で変更可能。HTML は字として表示。 |
| `orderPickModalContinueLabel` | カート追加後モーダルの「買い物を続ける」ボタンの文字 | 未入力の場合は「買い物を続ける」。管理画面で変更可能。HTML は字として表示。 |
| `showLocationLinks` | ロケーション名をリンク表示する（一括ON/OFF） | ON のとき、各 stock の `linkUrl` が空でないロケーションのみロケーション名をリンク表示。OFF のときはすべてテキスト（後方互換で `config.click.action` の open_map / open_url は利用可能）。 |

- **ロケーション別リンクURL**: `config.locations[].linkUrl` を管理画面のロケーション一覧「リンクURL」列で設定。App Proxy の `applyConfigToStocks` で各 stock に `linkUrl` を付与。スニペットは `showLocationLinks` が true かつ `stock.linkUrl` が空でないときのみリンクを描画。
- **近隣除外**: `config.locations[].excludeFromNearby` を管理画面のロケーション一覧「近隣除外」列で設定。App Proxy の `applyConfigToStocks` で各 stock に `excludeFromNearby` を付与。スニペットの近隣店舗表示では除外してソート・表示。
- **エリア/近隣店舗のデザイン**: 管理画面には項目なし。テーマ拡張のブロックスキーマ（カスタマイザー）で「**エリア/近隣店舗のデザイン**」として、背景色・文字色・文字サイズ・余白・**配置（左・中央・右）** を設定。**エリア見出しと近隣店舗見出しの両方**に同じスタイルを適用（スニペットで `buildRegionHeadingStyle()` を両方にインライン付与）。**折りたたみマーク（ Chevron ）は文字色を継承**（CSS で `color: inherit` / `border-top-color: currentColor`）。
- **店舗受け取りボタンのデフォルト動作**: ボタンタップで `location-stock-order-pick` イベント発火のあと、スニペット内で現在バリアントを 1 個カートに追加。`orderPickRedirectToCheckout` が true ならチェックアウトへリダイレクト。詳細は `docs/STORE_PICKUP_BUTTON.md`。

---

## 10. テーマ側の UX 微調整（実装済み）

- **目的**: 商品ページ上の在庫表示ブロックの見やすさ・使いやすさを上げる。
- **対応内容**（実装済み）:
  - **スマホ時の表示**: スニペットの CSS でメディアクエリ（`@media (max-width: 767px)`）を用い、モバイル向けの行間・パディング・フォントサイズを定義済み。
  - **注意書きの可読性**: `.lsi-notice` に `white-space: pre-line`、`max-height: 8em`、`overflow-y: auto` を指定済み。
  - **在庫ゼロ時のメッセージ**: 管理画面の**在庫表示設定** → **メッセージ文言**の「在庫なしメッセージ」（`messages.empty`）で設定。商品ページで在庫 0 件のときにその文言を表示。
  - **エリア/近隣店舗のデザイン**: テーマのカスタマイザー「エリア/近隣店舗のデザイン」で、背景色・文字色・文字サイズ・余白・配置（左・中央・右）を設定。**エリア見出しと近隣店舗見出しの両方**に同じスタイルを適用。**折りたたみマークは見出しの文字色を継承**（`color: inherit` / `currentColor`）。
  - **店舗受け取りボタン・Sold Out**: ボタンデザインはスキーマで設定。在庫なしかつ受け取り可能店舗では「Sold Out」をボタン風にグレーアウト表示（文言は管理画面で変更可）。**1行リスト**ではボタン領域（`.lsi-order-pick-wrap`）内でボタン・Sold Out を**中央配置**（`inline-flex` + `justify-content: center`）。同一ブロック内のボタン幅は最長に合わせて統一（`normalizeButtonWidths`）。
  - **テーブル・モバイル**: テーブル表示でボタン列幅が不足する場合は列幅をボタン幅＋セル余白に合わせて再計算。ボタンが 50% 超のときはボタンを次の行に 100% 幅で表示。ロケーション名・在庫数は折り返し表示。
  - **カート追加後**: リダイレクト OFF 時はモーダル（タイトル・本文は管理画面で設定可）と `cart:refresh` / `location-stock:cart-added` イベントでテーマ連携。Section Rendering API でカートドロワー等を更新可能。

---

## 11. データ分析機能

- **目的**: 商品ページ上の在庫表示ブロックの利用状況を把握し、改善や運用に活かす。
- **実装状況**: 分析画面（`app.analytics.jsx`）は実装済み。**Pro プラン専用**（公開アプリで Lite のときは「分析は Pro プランでご利用いただけます」と案内し、料金プランへのリンクを表示）。ロケーション別フィルターで「全て」選択時は全ロケーション表示；「全て」の状態から個別ロケーションをタップすると**そのロケーションのみ**が選択される（解除ではなく単一選択）。

- **収集したい指標**:

| 指標 | 説明 | 集計単位 |
|------|------|----------|
| **エリア表示数** | このアプリの在庫ブロックが表示された回数（日別） | 日別 |
| **近隣店舗クリック数** | 近隣店舗をクリックした回数（日別） | 日別 |
| **近隣店舗表示ロケーション数** | そのクリック時に表示されたロケーション数（日別） | 日別 |
| **店舗受け取りボタンのクリック数** | 「この店舗で受け取る」のクリック回数（日別） | 日別 |
| **店舗受け取りボタンのクリックロケーション数** | どのロケーションでクリックされたか（日別・ロケーション別） | 日別・ロケーション別 |

- **表示方針**:
  - 上記を**日別**で蓄積し、管理画面に一覧またはグラフで表示する。
  - 対象期間（例：直近7日・30日）の絞り込み、必要に応じて商品（バリアント）単位のフィルタも検討可能。

- **管理画面の表イメージ（合計＋日別）**  
  - **行**: 1行目を**合計**（選択期間内の全数値の合計）、2行目以降を**日付**（日別の数値）。  
  - **列**: 日付｜エリア表示回数｜近隣店舗クリック数｜（ロケーションごと）〇〇店舗表示｜店舗受け取りボタンクリック数｜（ロケーションごと）〇〇店舗クリック。  
  - ロケーション名（A店舗・B店舗など）は、ショップのロケーション一覧の表示名・公開名に合わせて動的に列を出す想定。

  **例（2/15 〜 2/17 の場合）**:

  | 日付 | エリア表示回数 | 近隣店舗クリック数 | A店舗表示 | B店舗表示 | C店舗表示 | 店舗受け取りボタンクリック数 | A店舗クリック | B店舗クリック | C店舗クリック |
  |------|----------------|---------------------|-----------|-----------|-----------|------------------------------|---------------|---------------|---------------|
  | 合計 | 100 | 10 | 5 | 3 | 2 | 10 | 5 | 3 | 2 |
  | 2/15 | 20 | 3 | 0 | 1 | 2 | 5 | 0 | 3 | 2 |
  | 2/16 | 40 | 3 | 1 | 2 | 0 | 3 | 3 | 0 | 0 |
  | 2/17 | 40 | 4 | 4 | 0 | 0 | 2 | 2 | 0 | 0 |

  - 実装時: 期間内の日別データを取得 → 合計行は各列を合算、日付行はその日の値だけを並べる。**可能**。

- **分析数値の解釈（カウントが増える要因）**  
  管理画面の「エリア表示回数」や日別の数値は**イベント回数**であり、必ずしも「ユニーク訪問数」とは一致しない。数が想定より多くなりうる主な要因は次のとおり。
  - **日付の基準**: 日付は**閲覧者のブラウザのローカル日付**（`new Date()` の年月日）で送っている。タイムゾーンが違うユーザーや、日付が変わる前後のアクセスでは「昨日」「今日」の振り分けが店舗の営業日とずれることがある。
  - **エリア表示回数**: 「在庫ブロックの表示に成功した回数」を 1 回とカウントしている。**同一ページ内でバリアント（色・サイズなど）を切り替えるたびに再取得するため、1 回の訪問で複数回カウントされる**。また、商品ページにブロックが複数ある場合はブロックごとに 1 回ずつ送信される。
  - **クローラー・ボット**: 検索エンジンやボットが商品ページにアクセスすると、在庫取得が走り、**エリア表示としてカウントされる**可能性がある（例: Googlebot など）。必要なら送信側で User-Agent を除外する処理を検討できる。

---

### 11.1 保存先をメタフィールドにした場合のリスクと対策

> 2026-12: PR #125 で、分析の回数はアプリの Postgres（`AnalyticsDaily`）に移した。この節はメタフィールドに保存していたころの検討として残す（`docs/ANALYTICS_RMW_AND_I18N.md` 1.1）。

保存先に**ショップのメタフィールド**（例: `location_stock.analytics_daily` など）を使う場合のリスクと、取りうる対策をまとめる。

| リスク | 内容 | 対策の例 |
|--------|------|----------|
| **容量制限** | メタフィールドの値にはサイズ上限（JSON で数十KB〜など）がある。日別データを1本の JSON に積み重ねると、数ヶ月〜1年で肥大化する。 | 保持する日数を決めて古い日付を捨てる（例：直近90日分のみ）。または「1メタフィールド＝1日」のように日付ごとにキーを分け、古いキーを定期的に削除する。 |
| **書き込み頻度・API制限** | ストアフロントから「1回表示＝1回APIでメタ更新」にすると、Admin API のレート制限に当たりやすい。 | ストアフロントでは送信だけ行い、**アプリ側でいったんバッファ**（メモリやキュー）に溜めて、**分単位・時間単位でまとめてメタフィールドを更新**する。または送信は軽いログだけにして、集計はバッチで行う。 |
| **同時更新** | 複数リクエストが同時に同じメタフィールドを読んで書き戻すと、片方の加算が消える（ロストアップデート）。 | 更新は**1プロセス・1ジョブに集約**する（例：キューを消費するワーカーが「読む→加算→書く」を直列で実行）。または日付単位でキーを分け、同じ日付の更新を同じワーカーに振る。 |
| **ストアフロントからは書けない** | テーマ／スニペットからはメタフィールドを直接書き込めない。 | ストアフロントは **App Proxy やアプリの API にイベントを送る**だけにし、**アプリサーバーが Admin API でメタフィールドを更新**する構成にする。 |
| **集計の柔軟性** | 日付範囲・ロケーション別・商品別などで後から集計を変えたい場合、大きな JSON を毎回読んで加工するのは手間。 | 必要な期間だけ保持する前提で設計する。複雑な集計が必要になったら、メタフィールドは「生データのコピー」や「キャッシュ」とし、本番の集計は外部DBに移すことも検討する。 |

**結論**: メタフィールドにすること自体は可能だが、**「イベントごとにメタを更新しない」「保持日数に上限を設ける」「更新は1箇所で直列に行う」**を守ればリスクを抑えられる。トラフィックが多くなったり、長期間・多軸での分析が必要になったら、Supabase 等の外部DBへの移行を想定したデータ構造にしておくとよい。

---

### 11.2 1日1レコード・数量のみの場合の容量と保持可能期間

> 2026-12: PR #125 で、分析の回数はアプリの Postgres（`AnalyticsDaily`）に移した。この節はメタフィールドに保存していたころの検討として残す（`docs/ANALYTICS_RMW_AND_I18N.md` 1.1）。

保存形式を「長期間＋商品ごとではなく、1日ごとに数量のみ」にした場合の目安。

- **想定する1日分のデータ例**（イメージ）:

```json
{
  "2025-02-28": {
    "areaDisplayCount": 100,
    "nearbyClickCount": 10,
    "nearbyDisplayByLocation": { "A": 5, "B": 3, "C": 2 },
    "orderPickClickCount": 10,
    "orderPickByLocation": { "A": 5, "B": 3, "C": 2 }
  }
}
```

- **1日あたりのサイズ概算**（JSON 文字列として）:
  - 日付キー＋共通キー＋数値: 約 150〜200 文字
  - ロケーション別オブジェクト: 1ロケーションあたり約 20〜30 文字（ID を短くする場合）
  - ロケーション 5 店舗で約 400〜500 バイト/日、20 店舗で約 700〜900 バイト/日程度

- **メタフィールドの上限**（Shopify の仕様）:
  - API 2026-04 以降: JSON メタフィールドの**書き込み**は **128KB（約 131,072 バイト）** が上限。
  - それより前の API では 2MB まで許容される場合があるが、新規実装では 128KB を前提にした方が安全。

- **128KB で保持できる日数の目安**:

| ロケーション数 | 1日あたり目安 | 128KB で保持できる日数 |
|----------------|----------------|-------------------------|
| 約 5 店舗      | 約 500 バイト | **約 250 日（8〜9 ヶ月）** |
| 約 20 店舗     | 約 800 バイト | **約 160 日（5〜6 ヶ月）** |
| 約 50 店舗     | 約 1,500 バイト | **約 85 日（約 3 ヶ月）** |

- **結論**:  
  - 「1日ごとに数量のみ」なら、**128KB の上限内でおおよそ 3〜9 ヶ月分**は保持できる想定。  
  - 店舗数が少ない（5 店舗程度）なら **約 8〜9 ヶ月**、多い（50 店舗程度）なら **約 3 ヶ月**が目安。  
  - それ以上残したい場合は「直近 N 日分だけメタに保存し、古い日付を削除する」ローテーションを入れるか、**メタフィールドを分割して保存する**か、外部DBに移行する。

---

### 11.3 メタフィールドを分割して保存する場合

> 2026-12: PR #125 で、分析の回数はアプリの Postgres（`AnalyticsDaily`）に移した。この節はメタフィールドに保存していたころの検討として残す（`docs/ANALYTICS_RMW_AND_I18N.md` 1.1）。

1本のメタフィールドではなく、**複数のメタフィールドに分けて保存する**方法なら、容量制限を気にせず長期間保持できる。

- **やり方の例（月単位で分割）**
  - キーを「月」ごとに分ける。例: `location_stock.analytics_2025_02`（2025年2月分）、`location_stock.analytics_2025_03`（3月分）…
  - 各メタフィールドの値は「その月の日付ごとのデータ」だけの JSON（1ヶ月分なので 30 日×500 バイト ≒ 15KB 程度で 128KB に余裕で収まる）。
  - 書き込み時: 対象日付の「月」に対応するキーを決め、そのメタを読んで該当日を更新し、書き戻す。
  - 参照時: 必要な月のキーだけ読む（例: 直近 30 日なら 1〜2 個のメタフィールドだけ読めばよい）。

- **難易度**
  - **難しくない**。日付から「キー（例: `analytics_YYYY_MM`）」を決めるロジックと、「該当メタを読む → 日付キーで更新 → 書く」を追加するだけ。既存の「1本の JSON で全期間」の実装を「キーを動的にする」ように変える程度。

- **注意点**
  - ショップあたりのメタフィールド「定義」数には上限（例: アプリあたり 256 など）があるが、月単位なら 1 年で 12 キーなので、数年〜十数年分を保持しても問題になりにくい。
  - 古い月を捨てる場合は、その月のキーのメタフィールドを削除する（または更新しない）運用にすればよい。

**まとめ**: 分割保存にすれば、**1メタ＝1ヶ月**などにしておくことで各メタは 128KB 以内に収まり、かつ長期間のデータをメタフィールドだけで持てる。実装コストもそれほど高くない。

- **月を跨いだ日別の期間表示**
  - 例: 「2/15 〜 3/15」のように月をまたぐ期間を指定したときは、**その期間に含まれる月のメタフィールドを複数読む**だけになる。
  - 手順: ① 表示したい開始日・終了日から「どの月が含まれるか」を計算（2/15〜3/15 → 2025_02 と 2025_03）。② それらのキー（例: `analytics_2025_02`, `analytics_2025_03`）のメタを取得（1回の GraphQL で複数キーを指定して取れる）。③ 各メタの JSON を「日付をキーにしたオブジェクト」としてマージ。④ 開始日〜終了日の範囲でフィルタして日付順に並べ、表示。
  - 月を跨いでも**難しくならない**。読むメタが 2〜3 個になるだけなので、API の読み取り回数・処理量とも増え方は小さい。

---

- **実装に必要な検討事項**（再掲・補足）:
  1. **保存先**: メタフィールドとする場合は上記リスク・対策を前提に設計。外部DB（Supabase 等）なら容量・同時更新・集計の柔軟性は取りやすいが、運用・コストは別途検討。
  2. **送信経路**: 商品ページ（スニペット）→ App Proxy またはアプリ API に POST。送信内容は「イベント種別・日付・オプション（ロケーションIDなど）」程度の軽いペイロードにし、集計はサーバー側で行う。
  3. **管理画面**: 新規ルート（例: `app.analytics.jsx`）で一覧・グラフを表示。日付範囲選択、指標の並びや凡例を用意。
  4. **プライバシー・負荷**: 個人を特定しない集計に留める。同一セッションの連打は1回にまとめるなど、送信頻度を抑える。

- **次のステップ**: 保存先（メタフィールド or 外部DB）と送信経路を決め、データ構造（例: `{ date, areaDisplayCount, nearbyClickCount, nearbyLocationCount, orderPickClickCount, orderPickByLocation }`）と API 仕様を定義してから、スニペットの送信処理と管理画面の表示を実装する。

---

## 12. 実装メモ（Theme Extension・Liquid 容量・UI）

- **Liquid 容量制限（100 KB）**: Theme App Extension の Liquid コンテンツ合計が **100 KB（102,400 バイト）** を超えるとビルドエラーになる。スニペット＋ブロックの合計をこの範囲に収めるため、以下の対策を実施済み。
  - クラス・ID のプレフィックスを `location-stock-indicator` から **`lsi`** に短縮。
  - CSS セレクタ用に Liquid 変数 **`_sel`**（`#lsi-{{ root_id }}`）を 1 回だけ定義し、繰り返しを削減。
  - JavaScript の変数名短縮・改行削減・コメント削除。テーブル再構築ループや `normalizeButtonWidths` 等を圧縮。
  - 新機能追加時は、行数・文字数増加に注意し、必要に応じて上記と同様の圧縮を行う。

- **テーブル列幅（モバイル）**: テーブル表示でボタン列幅（%）がボタン実幅に対して不足する場合、スニペット内の `adjustTableColumnWidthsForMobile` で列幅を再計算。ボタン幅＋セル左右パディングを考慮し、ボタン列を「ボタンが収まる最小幅」にし、残りをロケーション列幅（%）の設定に従ってロケーション列・在庫列で按分。ボタンが必要幅の 50% 超のときは、テーブルを 2 列に再構成し、ボタンを次の行に 100% 幅で表示（受取なし店舗はボタン行を出さない）。

- **ボタン幅の統一**: 同一ブロック内の「店舗で受け取る」ボタンと「Sold Out」表示の幅を、最も長いテキストに合わせて `minWidth` で統一（`normalizeButtonWidths`）。テーブル・リスト・2行表示いずれでも適用。

- **参照**: 店舗受け取りボタンの挙動・モーダル・イベントは `docs/STORE_PICKUP_BUTTON.md`、テーマ側のカート連携は `docs/THEME_CART_INTEGRATION.md`。

---

## 13. Lite / Pro プラン（Shopify App Pricing。PR #48・#50）

> この節は PR #48（App Pricing・Partner API で契約を読む）と PR #50（Pro の 1 か所 $2 の従量）の作り。**#48 → #50 → この docs の順に main へ入れる**。#50 が入るまでは 13.4 の従量は動かない。

### 13.1 プラン概要

| プラン | 料金 | ロケーション数 | 利用可能な機能 |
|--------|------|-----------------|----------------|
| **Lite** | $20/月（定額） | 最大 10 | 基本表示のみ（エリア・近隣店舗・店舗受け取り・分析なし） |
| **Pro** | $20/月 ＋ ロケーション数×$2/月（使用量のメーター `pro_location`） | 制限なし | 全機能 |

- 料金の形は **Shopify App Pricing**（2026-11-21 T の決定、#49）。プランと料金・無料体験は Partner Dashboard で作る。アプリは Billing API（`appSubscriptionCreate`・`appUsageRecordCreate`）を呼ばない。
- **カスタムアプリ（自社用）**: 全機能利用可能（課金なし）。今まで通り。
- **開発ストア**: 公開用では、本番の店と同じく App Pricing の契約で決める（Shopify のテスト課金なので請求されない）。以前の「開発ストアは契約なしで全機能」と `FORCE_PLAN_LITE` はやめた（#48）。Lite を試すときは開発ストアで Lite を選ぶ。
- **公開アプリ**: 未契約（`plan === null`）は基本の在庫表示も出さない（無料開放しない）。契約を読めなかった（`planCheckFailed`）ときも出さない（fail-closed）。画面では「未契約」と「確認できませんでした」を分ける。
- 無料体験は **Lite 7 日・Pro 14 日**（2026-11-22 T の決定、#49）。日数は Partner Dashboard のプランに入れる（アプリのコードには持たない）。

### 13.2 実装経路

| 項目 | 内容 |
|------|------|
| **プラン判定** | `app/utils/shopPlan.server.js` の `getShopPlan`。ロケーション数と、有効な契約（`currentAppInstallation.activeSubscriptions` の名前。Partner API がオンのときは 13.3）から `plan`（lite / pro / null）・`distribution`（inhouse / public）・`isDevelopmentStore`・`planCheckFailed`・`locationPlanMismatch`（Lite でロケーション数 > 10）を出す。プラン名に `Pro` → pro、`Lite` → lite。有効な契約があるのに名前から読めないときは lite（払っている店を止めない）。決まりは `app/utils/billing.js` の `getPlanFromActiveSubscriptions` |
| **ゲート** | `app/utils/planGate.js`（純関数）: `isStorefrontInventoryAllowed`・`isProFeaturesAllowed`・`requiresPlanSelection`。`adminWriteBlockReason`（設定の保存を止める理由: `plan_check_failed` / `plan_required` / `location_plan_mismatch`）は `shopPlan.server.js` の `adminWritePlanBlock` から、設定を保存する action が呼ぶ。料金プランの画面の文は `app/utils/planNotice.js` |
| **ルート共通** | `app/routes/app.jsx` の loader で `getShopPlan`。契約を読めなかった（`?check_failed=1`）・未契約（`?required=1`）・`locationPlanMismatch`（`?mismatch=1`）のときは、`/app`・`/app/plan` 以外を `/app/plan` へ回す |
| **ホーム** | `app._index.jsx` で「現在の料金プラン」「ロケーション数」。読めなかったときは「契約の状態を確認できませんでした」。開発ストアは「テスト課金のため請求されません」 |
| **料金プランページ** | `app.plan.jsx` で Lite / Pro の説明と、Shopify のプラン選択ページ（`https://admin.shopify.com/store/<店>/charges/<SHOPIFY_APP_HANDLE>/pricing_plans`）へのリンク（`target="_top"`）。URL は `billing.js` の `buildManagedPricingPlansUrl`。`SHOPIFY_APP_HANDLE` が無いと URL を作らない（既定値なし）。値段は画面に出さない（Shopify のページに出る） |
| **ロケーション設定** | `app.locations.jsx`。Pro 専用セクション（エリア・近隣店舗・店舗受け取り）は Lite ではグレーアウト・編集不可。保存のとき Lite は Pro 専用項目を送らない／OFF で上書き。未契約・読めなかった・Lite の上限超えのときは `adminWritePlanBlock` で保存しない |
| **分析** | `app.analytics.jsx`。公開アプリで Lite のときは中身を出さず、料金プランへの案内 |
| **ストアフロント** | App Proxy（`app/routes/apps.location-stock.js`）で `getShopPlan`。未契約・読めなかったときは在庫を返さない（`plan_required` など）。Lite のときは `config.future` の Pro 専用フラグを `false` にする |

### 13.3 契約を Partner API でも読む（既定オフ。#48・DECISIONS D10）

- `app/utils/partnerSubscription.server.js`。公開用で `PARTNER_API_SUBSCRIPTION_ENABLED=1` と `PARTNER_API_TOKEN`・`PARTNER_API_ORG_ID`・`PARTNER_API_APP_ID` がそろったときだけ、`activeSubscription(appId:, shopId:)` を聞く。
- 見つかれば正（項目の `handle` を名前として 13.2 と同じ決まり。**Partner のプランの handle に `lite` / `pro` を入れる**）。「契約なし」なら Admin API の結果。失敗なら Admin API だけで決め、両方読めなければ `planCheckFailed`。
- App Proxy から毎回呼ばれるので、店ごとに見つかった結果は 60 秒・契約なしは 15 秒覚える。失敗した店は 30 秒、429 のあとは 10 秒聞かない。詳細は `docs/PLAN_SETTINGS_DESIGN.md` 3.4。

### 13.4 Pro の 1 か所 $2 の従量（#50）

- `app/utils/appEventsUsage.server.js`。Pro の店で、**すべてのロケーション数**（10 か所を引かない）を単位として、App Events API（`POST https://api.shopify.com/app/{version}/events`）で 1 請求期間に 1 回送る（`computeProLocationUsage`）。メーターの handle は `pro_location`（`APP_EVENTS_HANDLE_PRO` で変えられる）。
- 送るのは管理画面の `app/routes/app.jsx` の loader（`getShopPlan(..., { reportUsage: true })`）からだけ。ストアフロント（App Proxy）からは送らない。待たない。
- 外へ送るのは `APP_EVENTS_USAGE_ENABLED=1` のときだけ（既定オフ）。オフでも数は DB の `AppUsageReport` に `disabled` で残す。
- 1 店・1 請求期間に 1 行（`AppUsageReport` の一意）＋ Shopify の `idempotency_key` で 2 回送らない。失敗は `failed`（HTTP の番号・理由・回数）で残して同じキーで送り直す。
- Shopify の App Pricing に上限（cap）は無いので、アプリ側の上限 `APP_EVENTS_USAGE_MAX_UNITS`（既定 100）を超えたら送らず `over_limit` で残す。
- トークンは**公開用アプリ自身の client ID と client secret**で `POST https://api.shopify.com/auth/access_token`（client_credentials）から取る（https://shopify.dev/docs/apps/build/app-events/send-events。別に作る API キーではない）。`APP_EVENTS_CLIENT_ID` / `APP_EVENTS_CLIENT_SECRET` があればそれ、無ければ公開用の `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`（同じ値なので入れなくてよい。片方だけはエラー）。サーバーが自社用（`resolvePlanDistribution` が inhouse）なら鍵を使わず送らない（`resolveAppEventsCredentials`）。
- 202 は「受け取った」だけ。請求に載ったかは Dev Dashboard の Logs（Type: App billing event）で見る。
- 料金プランの画面に、ロケーション数と使用量を出す。
- 決まっていないこと: `AppUsageReport` を `shop/redact` で消すか（個人情報は無い）。アンインストールの 24 時間後に期間が閉じ、それより後は送れない（`PERIOD_CLOSED`）。

### 13.5 参照

- 設計・料金・機能一覧: `docs/PLAN_SETTINGS_DESIGN.md`
- Partner Dashboard と Render の手順: `docs/listing/partner-dashboard-steps.md`（PR #53）
- コード: `app/utils/billing.js`、`app/utils/shopPlan.server.js`、`app/utils/planGate.js`、`app/utils/partnerSubscription.server.js`、`app/utils/appEventsUsage.server.js`（#50）
- Shopify: https://shopify.dev/docs/apps/launch/billing/shopify-app-pricing/subscription-billing/setup-usage-charges

---

## 14. 実装情報（現行バージョン）

審査申請や引き継ぎ用のスナップショット。変更があったら都度このセクションを更新すること。

### 14.1 技術スタック・構成

| 項目 | 内容 |
|------|------|
| **アプリ名（公開用）** | Location Stock（`shopify.app.public.toml` の `name`） |
| **フレームワーク** | React Router v7（Shopify App Remix 系）、Node.js |
| **言語** | JavaScript（app）、Liquid（Theme App Extension） |
| **セッション・DB** | Prisma + PostgreSQL（セッションストアと分析の日ごとの回数 `AnalyticsDaily`。PR #125 より前の分析はメタフィールド） |
| **デプロイ** | Render（`application_url` 等は toml 参照） |
| **API バージョン** | 2026-01（webhooks で指定。Admin API は CLI デフォルト） |

### 14.2 ルート一覧（管理画面・API）

| パス | ファイル | 説明 |
|------|----------|------|
| `/app` | `app._index.jsx` | ホーム（プラン・ロケーション数サマリー、StepCard） |
| `/app/locations` | `app.locations.jsx` | ロケーション設定（並び順・エリア・近隣・店舗受け取り・一覧） |
| `/app/settings` | `app.settings.jsx` | 在庫表示設定（閾値・マーク・ラベル・メッセージ・注意書き） |
| `/app/analytics` | `app.analytics.jsx` | 分析（Pro 専用。エリア表示・近隣クリック・店舗受け取りクリック） |
| `/app/plan` | `app.plan.jsx` | 料金プラン（Lite / Pro。Shopify のプラン選択ページへ移る） |
| App Proxy | `apps.location-stock.js` | `/apps/location-stock?variant_id=xxx` 在庫＋config 返却、分析イベント受信 |

### 14.3 拡張機能

| 種類 | 名前 | 説明 |
|------|------|------|
| **Theme App Extension** | `location-stock-theme` | ブロック「Location stock indicator」＋スニペット `location-stock-indicator.liquid`。商品ページでロケーション別在庫・近隣店舗・店舗受け取りボタンを表示。 |

### 14.4 メタフィールド（ショップスコープ）

| ネームスペース | キー | 用途 |
|----------------|------|------|
| `location_stock` | `config` | 在庫表示・ロケーション・並び順・エリア・近隣・店舗受け取り等の設定（JSON） |
| `location_stock` | `analytics_YYYY_MM` | PR #125 より前の月別の分析データ（日付別の表示回数・クリック数等）。#125 のあとは書き込まず、分析画面が DB（`AnalyticsDaily`）の数と足して表示する。 |

### 14.5 スコープと用途

| スコープ | 用途 |
|----------|------|
| `read_inventory` | バリアントの在庫レベル（ロケーション別）取得（App Proxy・管理画面） |
| `read_locations` | ロケーション一覧・住所・緯度経度・`localPickupSettingsV2`（店舗受け取り可否） |
| `read_products` | 商品バリアント情報（App Proxy で variant + inventoryLevels） |
| `read_shipping` | 配送プロファイル（`deliveryProfiles`）・ロケーション別「配送対応」「ローカルデリバリー対応」の判定 |
| `write_app_proxy` | App Proxy URL の登録（ストアフロントから `/apps/location-stock` でアクセス可能にする） |
| ~~`write_products`~~ | **削除済み**（商品書き込みなし。設定は Shop metafield）。 |

### 14.6 データの流れ（要約）

1. **管理画面**で保存 → ショップメタフィールド `location_stock.config`（JSON）に保存。
2. **商品ページ**で Theme Block が App Proxy（`/apps/location-stock?variant_id=xxx`）を呼び出し。
3. App Proxy がメタフィールド＋在庫＋配送プロファイル等を取得し、`config` と `stocks` を JSON で返す。
4. **スニペット**が `config` と `stocks` を受け取り、表示・絞り込み・並び順・近隣店舗・店舗受け取りボタンを適用。
5. **分析**（Pro）：ストアフロントから App Proxy に `action=analytics&event=...&date=...` で送信し、アプリの DB（`AnalyticsDaily`、PR #125）に日ごとの回数を足す。管理画面で表示（#125 より前のメタフィールドの数も足して表示）。

### 14.7 審査提出用ドキュメント

審査申請時に必要な情報のまとめは **`docs/APP_REVIEW_SUBMISSION.md`** を参照すること。

---

## 15. Shopify アプリ審査提出用情報

審査申請時に Partner Dashboard や申請フォームで入力する内容の整理。詳細・コピー用は **`docs/APP_REVIEW_SUBMISSION.md`** に記載している。

- **アプリ名**: Location Stock  
- **主な機能**: 商品ページに「ロケーション別在庫」「近隣店舗」「店舗受け取りボタン」を表示。管理画面で閾値・表示ルール・並び順・エリア・分析を設定可能。Lite / Pro プランあり。  
- **スコープ理由**: 上記「14.5 スコープと用途」を参照。各スコープの用途を審査用に簡潔に記載したものが `APP_REVIEW_SUBMISSION.md` にある。  
- **データの保存**: 設定はショップメタフィールド（`location_stock.config`）、分析の日ごとの回数はアプリの DB（`AnalyticsDaily`、PR #125。shop/redact で削除）。個人情報は収集しない。  
- **App Proxy**: ストアフロントから在庫・設定の取得および分析イベント受信に使用。  
- **Theme Extension**: ブロック「Location stock indicator」を商品ページに追加可能。
