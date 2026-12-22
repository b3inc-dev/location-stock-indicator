// app/routes/app.settings.jsx

import { useState, useMemo, useEffect, useRef } from "react";
import { useLoaderData, useFetcher } from "react-router";
import { SaveBar as AppSaveBar } from "@shopify/app-bridge-react";
import { AdminBlock, StatusBanner, SuccessToast } from "../components/admin-ui";
import { authenticate } from "../shopify.server";
import { adminWritePlanBlock } from "../utils/shopPlan.server.js";

// shop の location_stock.config を読むクエリ
const SHOP_CONFIG_QUERY = `#graphql
  query LocationStockConfig {
    shop {
      id
      metafield(namespace: "location_stock", key: "config") {
        id
        type
        value
      }
    }
  }
`;

// location_stock.config を保存するミューテーション
const SET_LOCATION_STOCK_CONFIG_MUTATION = `#graphql
  mutation SetLocationStockConfig($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields {
        id
        namespace
        key
        type
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

/**
 * loader:
 * 現在の config から
 * - symbols.inStock / lowStock / outOfStock
 * - quantity の文言（label / wrapper）
 * - labels.*
 * - messages.*
 * - notice.text
 * を抜き出して UI に渡す（並び順はロケーション設定で編集）
 */
export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);

  const gqlResponse = await admin.graphql(SHOP_CONFIG_QUERY);
  const result = await gqlResponse.json();

  const shopId = result?.data?.shop?.id;
  const metafield = result?.data?.shop?.metafield;

  if (!shopId) {
    console.error("[location-stock]", { route: "app.settings", shop: session?.shop ?? "(unknown)" }, "shopId is null in LocationStockConfig");
    return {
      ok: false,
      error: "お店の情報を読み取れませんでした。画面を開き直してから、もう一度お試しください。",
    };
  }

  let rawConfig = {};

  if (metafield && metafield.value) {
    try {
      rawConfig = JSON.parse(metafield.value);
    } catch (e) {
      console.error("[location-stock]", { route: "app.settings", shop: session?.shop ?? "(unknown)" }, "Failed to parse location_stock.config JSON in loader:", e);
      rawConfig = {};
    }
  }

  // 閾値（在庫ステータス判定）
  const thresholds = {
    outOfStockMax:
      typeof rawConfig?.thresholds?.outOfStockMax === "number"
        ? rawConfig.thresholds.outOfStockMax
        : 0,
    inStockMin:
      typeof rawConfig?.thresholds?.inStockMin === "number"
        ? rawConfig.thresholds.inStockMin
        : 5,
  };

  // 在庫マーク
  const symbols = {
    inStock: rawConfig?.symbols?.inStock ?? "◯",
    lowStock: rawConfig?.symbols?.lowStock ?? "△",
    outOfStock: rawConfig?.symbols?.outOfStock ?? "✕",
  };

  // 在庫数テキスト・単位（quantity の文言系）
  const quantityTexts = {
    label: rawConfig?.quantity?.quantityLabel ?? "在庫",
    wrapperBefore: rawConfig?.quantity?.wrapperBefore ?? "(",
    wrapperAfter: rawConfig?.quantity?.wrapperAfter ?? ")",
  };

  // ステータスラベル
  const labels = {
    inStock: rawConfig?.labels?.inStock ?? "在庫あり",
    lowStock: rawConfig?.labels?.lowStock ?? "残りわずか",
    outOfStock: rawConfig?.labels?.outOfStock ?? "在庫なし",
  };

  // メッセージ文言
  const messages = {
    loading:
      rawConfig?.messages?.loading ?? "在庫を読み込み中...",
    empty:
      rawConfig?.messages?.empty ??
      "現在、この商品の店舗在庫はありません。",
    error:
      rawConfig?.messages?.error ??
      "在庫情報の取得に失敗しました。時間をおいて再度お試しください。",
  };

  // 共通注意書き（空なら非表示）
  const notice = {
    text: rawConfig?.notice?.text ?? "",
  };

  // 表示ルール（凡例・注意書きの表示、行の表示内容、区切り文字）
  const display = {
    showLegend: typeof rawConfig?.display?.showLegend === "boolean" ? rawConfig.display.showLegend : true,
    showNotice: typeof rawConfig?.display?.showNotice === "boolean" ? rawConfig.display.showNotice : false,
    rowContentMode: rawConfig?.quantity?.rowContentMode ?? "symbol_and_quantity",
    listSeparator: typeof rawConfig?.display?.listSeparator === "string" ? rawConfig.display.listSeparator : "： ",
  };

  return {
    shop: session.shop,
    thresholds,
    symbols,
    quantityTexts,
    labels,
    messages,
    notice,
    display,
    rawConfig,
  };
}

/**
 * action: フォーム送信された値で
 * - symbols.xxx
 * - quantity の文言
 * - labels.*
 * - messages.*
 * - notice.text
 * だけを上書きして config を保存（並び順・上部固定はロケーション設定で編集）
 */
export async function action({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const shop = session?.shop ?? "(unknown)";
  const formData = await request.formData();

  // 公開用: 未契約・契約を読めない・Lite の上限超えのときは保存しない（自社用は通す）
  const planBlock = await adminWritePlanBlock(admin, session?.shop);
  if (planBlock) return planBlock;

  // 閾値
  const outOfStockMaxRaw = formData.get("threshold_out_of_stock_max");
  const inStockMinRaw = formData.get("threshold_in_stock_min");
  const outOfStockMax = Number.parseInt(String(outOfStockMaxRaw ?? ""), 10);
  const inStockMin = Number.parseInt(String(inStockMinRaw ?? ""), 10);
  const thresholdOutOfStockMax = Number.isFinite(outOfStockMax)
    ? Math.max(0, outOfStockMax)
    : 0;
  const thresholdInStockMin = Number.isFinite(inStockMin)
    ? Math.max(0, inStockMin)
    : 5;

  // 在庫マーク
  const symbolInStock =
    (formData.get("symbol_in_stock") || "").toString() || "◯";
  const symbolLowStock =
    (formData.get("symbol_low_stock") || "").toString() || "△";
  const symbolOutOfStock =
    (formData.get("symbol_out_of_stock") || "").toString() || "✕";

  // quantity の文言
  const quantityLabel = (formData.get("quantity_label") || "")
    .toString()
    .trim();
  const quantityWrapperBefore = (
    formData.get("quantity_wrapper_before") || ""
  )
    .toString()
    .trim();
  const quantityWrapperAfter = (
    formData.get("quantity_wrapper_after") || ""
  )
    .toString()
    .trim();

  // ステータスラベル
  const labelInStock = (formData.get("label_in_stock") || "")
    .toString()
    .trim();
  const labelLowStock = (formData.get("label_low_stock") || "")
    .toString()
    .trim();
  const labelOutOfStock = (formData.get("label_out_of_stock") || "")
    .toString()
    .trim();

  // メッセージ文言
  const messageLoading = (formData.get("message_loading") || "")
    .toString()
    .trim();
  const messageEmpty = (formData.get("message_empty") || "")
    .toString()
    .trim();
  const messageError = (formData.get("message_error") || "")
    .toString()
    .trim();

  // 共通注意書き
  const noticeText = (formData.get("notice_text") || "")
    .toString()
    .trim();

  // 表示ルール（凡例・注意書き・行の表示内容・区切り文字）
  const displayShowLegend = formData.get("display_show_legend");
  const displayShowNotice = formData.get("display_show_notice");
  const displayRowContentMode = (formData.get("display_row_content_mode") || "symbol_and_quantity").toString().trim();
  const displayListSeparator = (formData.get("display_list_separator") ?? "： ").toString();

  try {
    // まず現在の config を取得
    const gqlResponse = await admin.graphql(SHOP_CONFIG_QUERY);
    const result = await gqlResponse.json();

    const shopId = result?.data?.shop?.id;
    const metafield = result?.data?.shop?.metafield;
    let rawConfig = {};

    if (!shopId) {
      console.error("[location-stock]", { route: "app.settings", shop }, "shopId is null in LocationStockConfig (action)");
      return {
        ok: false,
        error: "お店の情報を読み取れませんでした。画面を開き直してから、もう一度保存してください。",
      };
    }

    if (metafield && metafield.value) {
      try {
        rawConfig = JSON.parse(metafield.value);
      } catch (e) {
        console.error("[location-stock]", { route: "app.settings", shop }, "Failed to parse location_stock.config JSON in action:", e);
        rawConfig = {};
      }
    }

    // 既存設定を保ちつつ、一部だけ上書き
    const nextConfig = {
      ...rawConfig,
      // 閾値
      thresholds: {
        ...(rawConfig.thresholds || {}),
        outOfStockMax: thresholdOutOfStockMax,
        inStockMin: thresholdInStockMin,
      },
      // 在庫マーク
      symbols: {
        ...(rawConfig.symbols || {}),
        inStock: symbolInStock,
        lowStock: symbolLowStock,
        outOfStock: symbolOutOfStock,
      },
      // クリック・リンク設定はロケーション設定で編集（ここでは上書きしない）
      // quantity の文言・行の表示内容（showQuantity など他のキーは保つ）
      quantity: {
        ...(rawConfig.quantity || {}),
        quantityLabel: quantityLabel || "在庫",
        wrapperBefore: quantityWrapperBefore || "(",
        wrapperAfter: quantityWrapperAfter || ")",
        rowContentMode: ["symbol_only", "symbol_and_quantity", "symbol_quantity_label", "quantity_only", "quantity_label"].includes(displayRowContentMode)
          ? displayRowContentMode
          : "symbol_and_quantity",
      },
      // 表示ルール（凡例・注意書きの表示、区切り文字）
      display: {
        showLegend: displayShowLegend === "on" || displayShowLegend === "true",
        showNotice: displayShowNotice === "on" || displayShowNotice === "true",
        listSeparator: displayListSeparator,
      },
      // ステータスラベル
      labels: {
        ...(rawConfig.labels || {}),
        inStock: labelInStock || "在庫あり",
        lowStock: labelLowStock || "残りわずか",
        outOfStock: labelOutOfStock || "在庫なし",
      },
      // メッセージ文言（空文字列も意図的な設定として保存する）
      messages: {
        ...(rawConfig.messages || {}),
        loading: messageLoading !== "" ? messageLoading : (rawConfig?.messages?.loading ?? "在庫を読み込み中..."),
        empty: messageEmpty !== "" ? messageEmpty : (rawConfig?.messages?.empty ?? "現在、この商品の店舗在庫はありません。"),
        error: messageError !== "" ? messageError : (rawConfig?.messages?.error ?? "在庫情報の取得に失敗しました。時間をおいて再度お試しください。"),
      },
      // 共通注意書き
      notice: {
        ...(rawConfig.notice || {}),
        text: noticeText || "",
      },
      // 拡張表示はロケーション設定で編集するため上書きしない
      future: rawConfig.future || {},
    };

    // JSON 文字列にして metafieldsSet で保存
    const saveResponse = await admin.graphql(
      SET_LOCATION_STOCK_CONFIG_MUTATION,
      {
        variables: {
          metafields: [
            {
              ownerId: shopId,
              namespace: "location_stock",
              key: "config",
              type: "json",
              value: JSON.stringify(nextConfig),
            },
          ],
        },
      }
    );

    const saveResult = await saveResponse.json();
    const userErrors =
      saveResult?.data?.metafieldsSet?.userErrors || [];

    if (userErrors.length > 0) {
      console.error("[location-stock]", { route: "app.settings", shop }, "metafieldsSet userErrors:", userErrors);
      return {
        ok: false,
        error: userErrors
          .map((e) => e.message || "保存に失敗しました。")
          .join("\n"),
      };
    }

    // フロント側で即座に反映できるよう、更新後の値も返す
    const thresholds = {
      outOfStockMax: nextConfig.thresholds.outOfStockMax,
      inStockMin: nextConfig.thresholds.inStockMin,
    };

    const display = {
      showLegend: !!nextConfig.display?.showLegend,
      showNotice: !!nextConfig.display?.showNotice,
      rowContentMode: nextConfig.quantity?.rowContentMode ?? "symbol_and_quantity",
      listSeparator: nextConfig.display?.listSeparator ?? "： ",
    };

    const symbols = {
      inStock: nextConfig.symbols.inStock,
      lowStock: nextConfig.symbols.lowStock,
      outOfStock: nextConfig.symbols.outOfStock,
    };

    const quantityTexts = {
      label: nextConfig.quantity.quantityLabel,
      wrapperBefore: nextConfig.quantity.wrapperBefore,
      wrapperAfter: nextConfig.quantity.wrapperAfter,
    };

    const labels = {
      inStock: nextConfig.labels.inStock,
      lowStock: nextConfig.labels.lowStock,
      outOfStock: nextConfig.labels.outOfStock,
    };

    const messages = {
      loading: nextConfig.messages.loading,
      empty: nextConfig.messages.empty,
      error: nextConfig.messages.error,
    };

    const notice = {
      text: nextConfig.notice.text,
    };

    return {
      ok: true,
      thresholds,
      symbols,
      quantityTexts,
      labels,
      messages,
      notice,
      display,
      savedConfig: nextConfig,
    };
  } catch (error) {
    console.error("[location-stock]", { route: "app.settings", shop }, "Error in /app/settings action:", error);
    return {
      ok: false,
      // 細かい理由はサーバーの記録（上の console.error）だけに残し、画面には店の人に分かる言葉を出す（5章・10章）
      error: "Shopify に保存できませんでした。時間をおいて、もう一度保存してください。",
    };
  }
}


/**
 * /app/settings の画面（UI ルールの形1: 区分ごとに左に見出し＋説明、右にカード。保存は Shopify の保存の帯）
 */
export default function AppSettings() {
  const loaderData = useLoaderData();
  const fetcher = useFetcher();

  const [initial, setInitial] = useState(() => ({
    thresholds: loaderData.thresholds ?? { outOfStockMax: 0, inStockMin: 5 },
    symbols: loaderData.symbols,
    quantityTexts: loaderData.quantityTexts,
    labels: loaderData.labels,
    messages: loaderData.messages,
    notice: loaderData.notice,
    display: loaderData.display ?? { showLegend: true, showNotice: false, rowContentMode: "symbol_and_quantity", listSeparator: "： " },
  }));

  const [state, setState] = useState(initial);
  const lastAppliedFetcherDataRef = useRef(null);

  // 保存成功時に state と initial を両方更新（同じ fetcher.data で二重適用しない）
  useEffect(() => {
    if (!fetcher.data || fetcher.data.ok !== true || !fetcher.data.symbols) return;
    if (lastAppliedFetcherDataRef.current === fetcher.data) return;
    lastAppliedFetcherDataRef.current = fetcher.data;
    const next = {
      thresholds: fetcher.data.thresholds ?? initial.thresholds,
      symbols: fetcher.data.symbols,
      quantityTexts: fetcher.data.quantityTexts,
      labels: fetcher.data.labels,
      messages: fetcher.data.messages,
      notice: fetcher.data.notice,
      display: fetcher.data.display ?? initial.display,
    };
    setState(next);
    setInitial(next);
  }, [fetcher.data]);

  const isDirty = useMemo(
    () => JSON.stringify(state) !== JSON.stringify(initial),
    [state, initial]
  );

  const saving = fetcher.state !== "idle";
  const saveErr = fetcher.data && fetcher.data.ok === false ? fetcher.data.error : null;
  // 保存できたら、保存のたびにトーストを出す（7章。同じ文でも fetcher.data が変わるたびに出す）
  const savedMessage = fetcher.state === "idle" && fetcher.data?.ok === true ? "保存しました" : null;

  const handleDiscard = () => setState(initial);
  const handleSave = () => {
    const fd = new FormData();
    fd.set("threshold_out_of_stock_max", String(state.thresholds.outOfStockMax));
    fd.set("threshold_in_stock_min", String(state.thresholds.inStockMin));
    fd.set("symbol_in_stock", state.symbols.inStock);
    fd.set("symbol_low_stock", state.symbols.lowStock);
    fd.set("symbol_out_of_stock", state.symbols.outOfStock);
    fd.set("quantity_label", state.quantityTexts.label);
    fd.set("quantity_wrapper_before", state.quantityTexts.wrapperBefore);
    fd.set("quantity_wrapper_after", state.quantityTexts.wrapperAfter);
    fd.set("label_in_stock", state.labels.inStock);
    fd.set("label_low_stock", state.labels.lowStock);
    fd.set("label_out_of_stock", state.labels.outOfStock);
    fd.set("message_loading", state.messages.loading);
    fd.set("message_empty", state.messages.empty);
    fd.set("message_error", state.messages.error);
    fd.set("notice_text", state.notice.text);
    fd.set("display_show_legend", state.display.showLegend ? "on" : "off");
    fd.set("display_show_notice", state.display.showNotice ? "on" : "off");
    fd.set("display_row_content_mode", state.display.rowContentMode);
    fd.set("display_list_separator", state.display.listSeparator);
    fetcher.submit(fd, { method: "post" });
  };

  // 画面の上のお知らせ枠は 1 つだけ（5章）。保存の失敗だけを出す
  const notice = saveErr ? { heading: "保存できませんでした", body: saveErr } : null;

  // 文字の欄と選ぶ欄の書き換え（state の形はこれまでと同じ）
  const setField = (group, key) => (e) =>
    setState((s) => ({ ...s, [group]: { ...s[group], [key]: e.target.value } }));
  const setCheck = (group, key) => (e) =>
    setState((s) => ({ ...s, [group]: { ...s[group], [key]: e.target.checked } }));

  return (
    <s-page heading="在庫表示設定">
      {/* 保存は Shopify の保存の帯（7章）。変更があるときだけ上に「保存」「破棄」を出す。送る中身は handleSave のまま */}
      <AppSaveBar id="settings-save-bar" open={isDirty || saving}>
        <button variant="primary" onClick={handleSave} disabled={saving} loading={saving ? "" : undefined}>保存</button>
        <button onClick={handleDiscard} disabled={saving}>破棄</button>
      </AppSaveBar>
      <SuccessToast message={savedMessage} trigger={fetcher.data} />
      <div className="Admin-body">
        {notice ? (
          <StatusBanner tone="critical" heading={notice.heading}>
            {notice.body}
          </StatusBanner>
        ) : null}

        <AdminBlock
          title="在庫の境目"
          description="在庫数がいくつのときに「在庫なし」「残りわずか」「在庫あり」とするかを決めます。2 つの数の間は「残りわずか」になります。"
        >
          <label>
            この数以下は「在庫なし」
            <input
              type="number"
              min={0}
              value={state.thresholds.outOfStockMax}
              onChange={(e) => {
                const v = e.target.value === "" ? 0 : Math.max(0, Number.parseInt(e.target.value, 10) || 0);
                setState((s) => ({
                  ...s,
                  thresholds: { ...s.thresholds, outOfStockMax: Number.isFinite(v) ? v : 0 },
                }));
              }}
            />
          </label>
          <label>
            この数以上は「在庫あり」
            <input
              type="number"
              min={0}
              value={state.thresholds.inStockMin}
              onChange={(e) => {
                const v = e.target.value === "" ? 5 : Math.max(0, Number.parseInt(e.target.value, 10) || 5);
                setState((s) => ({
                  ...s,
                  thresholds: { ...s.thresholds, inStockMin: Number.isFinite(v) ? v : 5 },
                }));
              }}
            />
          </label>
        </AdminBlock>

        <AdminBlock
          title="在庫マーク"
          description="商品ページの在庫と凡例に出すマークです。絵文字（例: 😊 / ⚠️ / ❌）も使えます。"
        >
          <label>
            在庫あり
            <input type="text" value={state.symbols.inStock} onChange={setField("symbols", "inStock")} />
          </label>
          <label>
            残りわずか
            <input type="text" value={state.symbols.lowStock} onChange={setField("symbols", "lowStock")} />
          </label>
          <label>
            在庫なし
            <input type="text" value={state.symbols.outOfStock} onChange={setField("symbols", "outOfStock")} />
          </label>
        </AdminBlock>

        <AdminBlock
          title="在庫数の前後の文字"
          description="在庫数の前に付ける言葉と、数を囲む文字です。在庫数を出すかどうかは、テーマのアプリブロックで決めます。"
        >
          <label>
            在庫数の前の言葉
            <input type="text" value={state.quantityTexts.label} onChange={setField("quantityTexts", "label")} placeholder="例: 在庫" />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <label style={{ flex: "1 1 0", minWidth: 0 }}>
              数の前に付ける文字
              <input type="text" value={state.quantityTexts.wrapperBefore} onChange={setField("quantityTexts", "wrapperBefore")} placeholder="例: (" />
            </label>
            <label style={{ flex: "1 1 0", minWidth: 0 }}>
              数の後ろに付ける文字
              <input type="text" value={state.quantityTexts.wrapperAfter} onChange={setField("quantityTexts", "wrapperAfter")} placeholder="例: )" />
            </label>
          </div>
        </AdminBlock>

        <AdminBlock
          title="在庫の状態の言葉"
          description="マークと一緒に出す言葉です。凡例と在庫の一覧の両方で使います。"
        >
          <label>
            在庫あり
            <input type="text" value={state.labels.inStock} onChange={setField("labels", "inStock")} placeholder="例: 在庫あり" />
          </label>
          <label>
            残りわずか
            <input type="text" value={state.labels.lowStock} onChange={setField("labels", "lowStock")} placeholder="例: 残りわずか" />
          </label>
          <label>
            在庫なし
            <input type="text" value={state.labels.outOfStock} onChange={setField("labels", "outOfStock")} placeholder="例: 在庫なし" />
          </label>
        </AdminBlock>

        <AdminBlock
          title="お知らせの文"
          description="読み込み中・在庫がないとき・読み込めなかったときに商品ページに出す文です。空欄のときはアプリの決まりの文を出します。"
        >
          <label>
            読み込み中
            <textarea rows={3} value={state.messages.loading} onChange={setField("messages", "loading")} />
          </label>
          <label>
            在庫がないとき
            <textarea rows={3} value={state.messages.empty} onChange={setField("messages", "empty")} />
          </label>
          <label>
            読み込めなかったとき
            <textarea rows={3} value={state.messages.error} onChange={setField("messages", "error")} />
          </label>
        </AdminBlock>

        <AdminBlock
          title="注意書き"
          description="すべての商品ページに同じように出したい注意書きです。"
        >
          <label>
            注意書きの文
            <textarea
              rows={3}
              value={state.notice.text}
              onChange={setField("notice", "text")}
              placeholder="例: 在庫は店舗間で移動する場合があります。ご来店前に店舗へ在庫をご確認ください。"
            />
          </label>
        </AdminBlock>

        <AdminBlock
          title="表示のしかた"
          description="凡例と注意書きを出すか、1 行に何を出すか、区切りの文字を決めます。位置や色は、テーマのカスタマイザーで変えます。"
        >
          <label>
            <input type="checkbox" checked={state.display.showLegend} onChange={setCheck("display", "showLegend")} />
            凡例を出す
          </label>
          <label>
            <input type="checkbox" checked={state.display.showNotice} onChange={setCheck("display", "showNotice")} />
            注意書きを出す（文は「注意書き」で入力）
          </label>
          <label>
            1 行に出すもの
            <select value={state.display.rowContentMode} onChange={setField("display", "rowContentMode")}>
              <option value="symbol_only">マークだけ（◯△✕）</option>
              <option value="symbol_and_quantity">マーク＋在庫数</option>
              <option value="symbol_quantity_label">マーク＋在庫数＋言葉</option>
              <option value="quantity_only">在庫数だけ</option>
              <option value="quantity_label">在庫数＋言葉</option>
            </select>
          </label>
          <label>
            区切りの文字（ロケーション名と在庫の間）
            <input type="text" value={state.display.listSeparator} onChange={setField("display", "listSeparator")} placeholder="： " />
          </label>
        </AdminBlock>
      </div>
    </s-page>
  );
}
