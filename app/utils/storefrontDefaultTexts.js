// 在庫表示設定で空欄のときに入れる、商品ページ（お客様）向けの既定の文。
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
};
