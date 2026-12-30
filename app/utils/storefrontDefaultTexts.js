// 在庫表示設定・ロケーション設定で空欄のときに入れる（または薄い字で見せる）、商品ページ（お客様）向けの既定の文。
// 管理画面の言葉ではないので管理画面の辞書（app/i18n）には入れない。
// お客様の言語に合わせるのは、お客様向けの文をまとめて直す別の PR で行う。
export const STOREFRONT_DEFAULT_TEXTS = {
  quantityLabel: "在庫",
  labels: {
    inStock: "在庫あり",
    lowStock: "残りわずか",
    outOfStock: "在庫なし",
  },
  messages: {
    loading: "在庫を読み込み中...",
    empty: "現在、この商品の店舗在庫はありません。",
    error: "在庫情報の取得に失敗しました。時間をおいて再度お試しください。",
  },
  // ロケーション設定（店舗受け取りボタン・エリア・近隣店舗）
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
};
