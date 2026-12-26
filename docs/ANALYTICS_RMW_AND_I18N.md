# 分析 RMW と管理 UI 英文化 — 方針（Phase 3）

巨大改修は分割する。本ドキュメントは方針のみ（実装は後続 PR）。

## 1. 分析 metafield の Read-Modify-Write 限界

現状（`app/analytics.server.js`）:

- イベントごとに月キー metafield を読み、JSON を加算して `metafieldsSet` で書き戻す。
- 同時書き込みでロストアップデートしうる。App Proxy からの高頻度呼び出しで Admin API を消費する。

方針（段階）:

1. **短期**: App Proxy GET の在庫経路から分析・課金副作用を外す（本 Phase で usage 報告は分離）。分析は既存の analytics クエリ／POST に限定。
2. **中期**: プロセス内バッファ（短い flush 間隔）または外部ストア（Postgres 等）へイベントを積み、集約書き込みにする。
3. **長期**: metafield を集計の正本にしない場合は、管理 UI が外部ストアを読む。

未実施: バッファ／外部ストア実装。本番 DB 追加は承認後。

### 1.1 数え落ちを無くす置き場の比較（2026-12-26 時点の案・未実施）

前提（コードで確認した範囲）:

- 1 件の記録ごとに Admin API を 2 回（読む・`metafieldsSet`）呼ぶ。月キー 1 つにその月の全日が入る。
- 同じ月キーへ同時に書くと `compareDigest` で STALE_OBJECT になり、読み直して再試行する（今の main は 3 回まで。PR #122 が main に入ると、間を空けて 5 回まで）。同時が 5 件を大きく超えると数え落ちは残る。
- DB はすでに Postgres（`prisma/schema.prisma`、今は `Session` だけ）。Ciara の start は `npm run setup && npm run start`（`prisma migrate deploy` を含む、[APP_AND_RENDER_CONFIG.md](APP_AND_RENDER_CONFIG.md)）なので、migration を足すと **main に入れた時点で本番 DB の形が変わる**。

| 案 | 中身 | ぶつかり | Admin API | 変更の大きさ | 注意 |
|---|---|---|---|---|---|
| A 日ごとのキー | `analytics_YYYY_MM_DD` に分ける | **同じ日の同時は今と同じくぶつかる**（記録はほぼ全部「今日」なので、ほとんど減らない） | 変わらず 2 回／件。分析画面の読みは日数分に増える | 小 | 1 つの値が小さくなるだけ。数え落ちの直しにはならない |
| B DB で数える | 例: `AnalyticsDaily(shop, date, metric, locationId, count)` に upsert で `count + 1` | 起きない（DB が 1 行ずつ足す） | 0 回／件（今の 2 回が要らない） | 中（model・migration・記録と読みの差しかえ） | 本番 DB に表が 1 つ増える＝T さんの承認。過去の月は metafield から読む切りかえが要る |
| C プロセス内でまとめて書く | 数秒ためて 1 回で足す | 減るが残る | 減る | 中 | Render の再起動・deploy でためた分が消える。複数台では効かない |

おすすめ: **B**。進め方の案（どれも PR ごとに T さんの承認で main へ）:

1. 表と記録の差しかえ（DB に書く。metafield への書き込みはやめる）。
2. 分析画面の読みを「DB にある日は DB、無い日は今の metafield」にする（過去分はそのまま見える）。
3. しばらく様子を見て、metafield の読みを残すか決める。

決めること（T さん）: B で進めるか／いつ main に入れるか（本番 DB の表が増える）。

## 2. 管理 UI 英文化（App Store 向け）

現状: 管理画面文言は日本語ハードコード。Theme `locales/en.default.json` はテンプレ残骸。

方針:

- App Store 公開アプリの管理 UI は **英語を既定**とし、日本語は後続で locale 化を検討する。
- Theme ブロックのマーチャント向け schema ラベルも英語化を検討（既存店舗の日本語ラベル変更は破壊的なので、公開アプリバージョンで切替）。
- Ciara（inhouse）は当面日本語のままでよい（同一コードのため、英語化時は両環境に影響 → 段階リリース）。

未実施: 文言置換 PR。本 Phase では方針のみ。
