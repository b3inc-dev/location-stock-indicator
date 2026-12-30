// app/routes/app.locations.jsx

import { useRef, useState, useMemo, useEffect } from "react";
import { useLoaderData, useFetcher, useRevalidator, useOutletContext } from "react-router";
import { SaveBar as AppSaveBar } from "@shopify/app-bridge-react";
import {
  AdminBlock,
  DeleteIconButton,
  EditCell,
  EditRow,
  EditTable,
  MoveIconButton,
  StatusBanner,
  SuccessToast,
} from "../components/admin-ui";
import shopify from "../shopify.server";
import { useI18n } from "../i18n/I18nContext";
import { STOREFRONT_DEFAULT_TEXTS as DEFAULT_TEXTS } from "../utils/storefrontDefaultTexts";

/**
 * ロケーション一覧 + shop メタフィールド(location_stock.config) を取得
 * - localPickupSettingsV2: 店舗受け取り対応の有無（read_locations または read_shipping が必要）
 */
import { loadLocationDeliveryFlags } from "../utils/deliveryProfiles.js";

const LOCATIONS_AND_CONFIG_QUERY = `#graphql
  query LocationsAndConfig {
    shop {
      id
      metafield(namespace: "location_stock", key: "config") {
        value
      }
    }
    locations(first: 250) {
      nodes {
        id
        name
        fulfillsOnlineOrders
        localPickupSettingsV2 {
          pickupTime
        }
      }
    }
  }
`;

const SAVE_CONFIG_MUTATION = `#graphql
  mutation SaveLocationStockConfig($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields {
        id
        namespace
        key
      }
      userErrors {
        field
        message
      }
    }
  }
`;

/** 管理画面エラー時に shop・ルートをログに含める（REQUIREMENTS §8） */
function logLocationsError(shop, context, message, detail) {
  const prefix = "[location-stock]";
  const ctx = { route: "app.locations", shop: shop || "(unknown)" };
  if (detail !== undefined) console.error(prefix, ctx, message, detail);
  else console.error(prefix, ctx, message);
}

export async function loader({ request }) {
  const { admin, session } = await shopify.authenticate.admin(request);
  const shop = session?.shop ?? "(unknown)";

  const res = await admin.graphql(LOCATIONS_AND_CONFIG_QUERY);
  const result = await res.json();

  if (result.errors && result.errors.length > 0) {
    logLocationsError(shop, "loader", "LocationsAndConfig errors:", result.errors);
    throw new Response("Failed to load locations", { status: 500 });
  }

  const shopData = result.data.shop;
  const locations = result.data.locations.nodes || [];
  const metafieldValue = shopData.metafield?.value;

  let deliveryFlagsByLocationId = new Map();
  try {
    const debugDelivery =
      typeof request !== "undefined" &&
      new URL(request.url).searchParams.get("debug") === "delivery";
    const locationIds = locations.map((loc) => loc.id).filter(Boolean);
    const loaded = await loadLocationDeliveryFlags(admin, session, {
      allLocationIds: locationIds,
      logDebug: debugDelivery,
    });
    deliveryFlagsByLocationId = loaded.flags;
    if (loaded.source === "none") {
      console.warn(
        "[location-stock]",
        { route: "app.locations", shop },
        "Could not load delivery flags (missing read_shipping / read_markets, API limit, or MDS read failure)."
      );
    } else if (loaded.source === "deliveryProfiles" && deliveryFlagsByLocationId.size === 0) {
      console.warn(
        "[location-stock]",
        { route: "app.locations", shop },
        "deliveryProfiles returned 0 flags. Check that delivery profiles exist in Settings > Shipping and delivery."
      );
    }
  } catch (e) {
    console.warn(
      "[location-stock]",
      { route: "app.locations", shop },
      "Delivery flags query failed (scope or network):",
      e instanceof Error ? e.message : e
    );
  }

  let config = null;
  if (metafieldValue) {
    try {
      config = JSON.parse(metafieldValue);
    } catch (e) {
      logLocationsError(shop, "loader", "Failed to parse location_stock.config JSON:", e);
    }
  }

  const locationsConfig = Array.isArray(config?.locations)
    ? config.locations
    : [];

  const regionGroupsRaw = Array.isArray(config?.regionGroups)
    ? config.regionGroups.filter((g) => g && g.id && g.name)
    : [];
  const regionGroups = regionGroupsRaw
    .map((g, i) => ({ ...g, sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : i + 1 }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const rows = locations
    .map((loc) => {
      const cfg = locationsConfig.find((c) => c.locationId === loc.id);
      const flags = deliveryFlagsByLocationId.get(loc.id) || {
        hasShipping: false,
        hasLocalDelivery: false,
      };

      return {
        locationId: loc.id,
        shopifyName: loc.name,
        fulfillsOnlineOrders: !!loc.fulfillsOnlineOrders,
        hasShipping: flags.hasShipping,
        hasLocalDelivery: flags.hasLocalDelivery,
        storePickupEnabled: !!loc.localPickupSettingsV2,
        enabled: cfg ? cfg.enabled !== false : true,
        publicName: cfg?.publicName || loc.name,
        sortOrder:
          typeof cfg?.sortOrder === "number" ? cfg.sortOrder : 999999,
        fromConfig: !!cfg,
        regionGroupId: cfg?.regionGroupId ?? "",
        excludeFromNearby: !!cfg?.excludeFromNearby,
        linkUrl: (cfg && typeof cfg.linkUrl === "string") ? cfg.linkUrl.trim() : "",
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const allowedSortModes = [
    "location_name_asc",
    "quantity_desc",
    "quantity_asc",
    "in_stock_first",
    "store_pickup_first",
    "shipping_first",
    "local_delivery_first",
  ];
  const sortMode =
    config?.sort?.mode && allowedSortModes.includes(config.sort.mode)
      ? config.sort.mode
      : "none";
  const pinnedLocationId =
    typeof config?.pinnedLocationId === "string" && config.pinnedLocationId.trim() !== ""
      ? config.pinnedLocationId.trim()
      : null;

  const future = {
    groupByRegion: !!config?.future?.groupByRegion,
    regionAccordionEnabled: !!config?.future?.regionAccordionEnabled,
    nearbyFirstEnabled: !!config?.future?.nearbyFirstEnabled,
    nearbyOtherCollapsible: !!config?.future?.nearbyOtherCollapsible,
    nearbyHeading: (config?.future?.nearbyHeading && String(config.future.nearbyHeading).trim()) || "",
    nearbyOtherHeading: (config?.future?.nearbyOtherHeading && String(config.future.nearbyOtherHeading).trim()) || "",
    nearbyIntroMessage: (config?.future?.nearbyIntroMessage && String(config.future.nearbyIntroMessage).trim()) || "",
    nearbyLoadingMessage: (config?.future?.nearbyLoadingMessage && String(config.future.nearbyLoadingMessage).trim()) || "",
    nearbyUnavailableMessage: (config?.future?.nearbyUnavailableMessage && String(config.future.nearbyUnavailableMessage).trim()) || "",
    nearbyNotFoundMessage: (config?.future?.nearbyNotFoundMessage && String(config.future.nearbyNotFoundMessage).trim()) || "",
    orderPickModalCartLabel: (config?.future?.orderPickModalCartLabel && String(config.future.orderPickModalCartLabel).trim()) || "",
    orderPickModalContinueLabel: (config?.future?.orderPickModalContinueLabel && String(config.future.orderPickModalContinueLabel).trim()) || "",
    showOrderPickButton: !!config?.future?.showOrderPickButton,
    orderPickButtonLabel: config?.future?.orderPickButtonLabel ?? DEFAULT_TEXTS.orderPick.buttonLabel,
    orderPickAddingLabel: config?.future?.orderPickAddingLabel ?? "",
    orderPickAddedLabel: config?.future?.orderPickAddedLabel ?? DEFAULT_TEXTS.orderPick.addedLabel,
    orderPickOutOfStockLabel: config?.future?.orderPickOutOfStockLabel ?? "Sold Out",
    orderPickModalTitle: config?.future?.orderPickModalTitle ?? DEFAULT_TEXTS.orderPick.modalTitle,
    orderPickModalBody: config?.future?.orderPickModalBody ?? DEFAULT_TEXTS.orderPick.modalBody,
    orderPickRedirectToCheckout: !!config?.future?.orderPickRedirectToCheckout,
    regionUnsetLabel: (config?.future?.regionUnsetLabel && String(config.future.regionUnsetLabel).trim()) || DEFAULT_TEXTS.regionUnsetLabel,
    showLocationLinks: !!config?.future?.showLocationLinks,
  };

  const allowedLocationsModes = ["all", "online_only", "custom_from_app"];
  const locationsMode =
    typeof config?.locationsMode === "string" &&
    allowedLocationsModes.includes(config.locationsMode)
      ? config.locationsMode
      : "all";
  // 未設定は true（Proxy の applyConfigToStocks と互換）
  const usePublicName =
    typeof config?.usePublicName === "boolean" ? config.usePublicName : true;

  return {
    shopId: shopData.id,
    rows,
    sortMode,
    pinnedLocationId,
    regionGroups,
    future,
    locationsMode,
    usePublicName,
  };
}

export async function action({ request }) {
  const { admin, session } = await shopify.authenticate.admin(request);
  const shop = session?.shop ?? "(unknown)";
  const formData = await request.formData();

  const shopId = formData.get("shopId");
  if (!shopId) {
    return {
      ok: false,
      errorKey: "locations.error.loadShopOnSave",
    };
  }

  // 既存の config を取得（在庫表示設定など他項目を上書きしないため）
  const configRes = await admin.graphql(LOCATIONS_AND_CONFIG_QUERY);
  const configResult = await configRes.json();
  const metafieldValue = configResult?.data?.shop?.metafield?.value;
  let currentConfig = {};
  if (metafieldValue) {
    try {
      currentConfig = JSON.parse(metafieldValue);
    } catch (e) {
      logLocationsError(shop, "action", "Failed to parse location_stock.config in action:", e);
    }
  }

  const locationIds = formData.getAll("locationId").map(String);
  const publicNames = formData.getAll("publicName").map(String);
  const sortOrdersRaw = formData.getAll("sortOrder").map(String);
  const regionGroupIds = formData.getAll("regionGroupId").map((id) => (id === "" ? null : id));
  const linkUrls = formData.getAll("linkUrl").map((v) => (typeof v === "string" ? v : "").trim());

  const enabledIds = new Set(
    formData.getAll("enabledLocationId").map(String)
  );
  const excludeFromNearbyIds = new Set(
    formData.getAll("excludeFromNearbyLocationId").map(String)
  );

  let regionGroups = currentConfig.regionGroups;
  const regionGroupsJson = formData.get("region_groups_json");
  if (typeof regionGroupsJson === "string" && regionGroupsJson.trim() !== "") {
    try {
      const parsed = JSON.parse(regionGroupsJson);
      const list = Array.isArray(parsed) ? parsed.filter((g) => g && g.id && g.name) : regionGroups;
      regionGroups = list
        .map((g, i) => ({ ...g, sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : i + 1 }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    } catch (_) { /* JSON パース失敗時は既存を維持 */ }
  }
  if (!Array.isArray(regionGroups)) regionGroups = [];

  const locations = locationIds.map((locationId, index) => {
    const publicName = publicNames[index] || "";
    const sortOrderStr = sortOrdersRaw[index] || "";
    const parsedSort = Number.parseInt(sortOrderStr, 10);
    const sortOrder = Number.isFinite(parsedSort) ? parsedSort : 999999;
    const regionGroupId = regionGroupIds[index] ?? null;
    const linkUrl = linkUrls[index] ?? "";

    return {
      locationId,
      enabled: enabledIds.has(locationId),
      publicName: publicName || "",
      sortOrder,
      regionGroupId: regionGroupId || undefined,
      excludeFromNearby: excludeFromNearbyIds.has(locationId),
      linkUrl: linkUrl || "",
    };
  });

  const allowedSortModes = [
    "location_name_asc",
    "quantity_desc",
    "quantity_asc",
    "in_stock_first",
    "store_pickup_first",
    "shipping_first",
    "local_delivery_first",
  ];
  const sortModeRaw = (formData.get("sort_mode") || "").toString();
  const sortMode = allowedSortModes.includes(sortModeRaw) ? sortModeRaw : "none";
  const pinnedLocationIdRaw = (formData.get("pinnedLocationId") || "").toString().trim();
  const pinnedLocationId = pinnedLocationIdRaw !== "" ? pinnedLocationIdRaw : null;

  const future = {
    ...(currentConfig.future || {}),
    groupByRegion: formData.get("future_group_by_region") === "on",
    regionAccordionEnabled: formData.get("future_region_accordion") === "on",
    nearbyFirstEnabled: formData.get("future_nearby_first") === "on",
    nearbyOtherCollapsible: formData.get("future_nearby_other_collapsible") === "on",
    nearbyHeading: (formData.get("future_nearby_heading") || "").toString().trim(),
    nearbyOtherHeading: (formData.get("future_nearby_other_heading") || "").toString().trim(),
    // 近隣店舗の文とポップアップのボタン（空＝ストアフロントの既定の文）
    nearbyIntroMessage: (formData.get("future_nearby_intro_message") || "").toString().trim(),
    nearbyLoadingMessage: (formData.get("future_nearby_loading_message") || "").toString().trim(),
    nearbyUnavailableMessage: (formData.get("future_nearby_unavailable_message") || "").toString().trim(),
    nearbyNotFoundMessage: (formData.get("future_nearby_not_found_message") || "").toString().trim(),
    orderPickModalCartLabel: (formData.get("future_order_pick_modal_cart_label") || "").toString().trim(),
    orderPickModalContinueLabel: (formData.get("future_order_pick_modal_continue_label") || "").toString().trim(),
    showOrderPickButton: formData.get("future_show_order_pick_button") === "on",
    orderPickButtonLabel: (formData.get("future_order_pick_button_label") || DEFAULT_TEXTS.orderPick.buttonLabel).toString().trim(),
    orderPickAddingLabel: (formData.get("future_order_pick_adding_label") ?? "").toString().trim(),
    orderPickAddedLabel: (formData.get("future_order_pick_added_label") || DEFAULT_TEXTS.orderPick.addedLabel).toString().trim(),
    orderPickOutOfStockLabel: (formData.get("future_order_pick_out_of_stock_label") || "Sold Out").toString().trim(),
    orderPickModalTitle: (formData.get("future_order_pick_modal_title") || DEFAULT_TEXTS.orderPick.modalTitle).toString().trim(),
    orderPickModalBody: (formData.get("future_order_pick_modal_body") || DEFAULT_TEXTS.orderPick.modalBody).toString().trim(),
    orderPickRedirectToCheckout: formData.get("future_order_pick_redirect_to_checkout") === "on",
    regionUnsetLabel: (formData.get("future_region_unset_label") || DEFAULT_TEXTS.regionUnsetLabel).toString().trim() || DEFAULT_TEXTS.regionUnsetLabel,
    showLocationLinks: formData.get("future_show_location_links") === "on",
  };

  const allowedLocationsModes = ["all", "online_only", "custom_from_app"];
  const locationsModeRaw = (formData.get("locationsMode") || "").toString();
  const locationsMode = allowedLocationsModes.includes(locationsModeRaw)
    ? locationsModeRaw
    : "all";
  const usePublicName = formData.get("usePublicName") === "on";

  const nextConfig = {
    ...currentConfig,
    locations,
    locationsMode,
    usePublicName,
    sort: { ...(currentConfig.sort || {}), mode: sortMode },
    pinnedLocationId: pinnedLocationId ?? null,
    regionGroups,
    future,
  };

  const saveResponse = await admin.graphql(SAVE_CONFIG_MUTATION, {
    variables: {
      metafields: [
        {
          namespace: "location_stock",
          key: "config",
          type: "json",
          ownerId: shopId,
          value: JSON.stringify(nextConfig),
        },
      ],
    },
  });

  const saveResult = await saveResponse.json();
  const userErrors = saveResult.data?.metafieldsSet?.userErrors || [];

  if (userErrors.length > 0) {
    logLocationsError(shop, "action", "metafieldsSet userErrors:", userErrors);
    return {
      ok: false,
      // Shopify が返した理由を添える（5章）。細かい中身はサーバーの記録にも残る
      // 画面で「Shopify に保存できませんでした。」（辞書の文）の後ろに続ける
      errorKey: "locations.error.shopify",
      errorDetails: userErrors.map((e) => e?.message).filter(Boolean),
      userErrors,
    };
  }

  return { ok: true };
}

/**
 * ロケーション設定（UI ルールの形1の区分 + 形3の一覧の表。保存は Shopify の保存の帯）
 */
const defaultFuture = {
  groupByRegion: false,
  regionAccordionEnabled: false,
  nearbyFirstEnabled: false,
  nearbyOtherCollapsible: false,
  nearbyOtherHeading: "",
  nearbyIntroMessage: "",
  nearbyLoadingMessage: "",
  nearbyUnavailableMessage: "",
  nearbyNotFoundMessage: "",
  orderPickModalCartLabel: "",
  orderPickModalContinueLabel: "",
  showOrderPickButton: false,
  orderPickButtonLabel: DEFAULT_TEXTS.orderPick.buttonLabel,
  orderPickAddingLabel: "",
  orderPickAddedLabel: DEFAULT_TEXTS.orderPick.addedLabel,
  orderPickOutOfStockLabel: "Sold Out",
  orderPickModalTitle: DEFAULT_TEXTS.orderPick.modalTitle,
  orderPickModalBody: DEFAULT_TEXTS.orderPick.modalBody,
  orderPickRedirectToCheckout: false,
  regionUnsetLabel: DEFAULT_TEXTS.regionUnsetLabel,
  showLocationLinks: false,
};

/** Pro プラン用のしるし（見出しの横）。色で意味を付けない灰色のバッジ（1章） */
function ProBadge() {
  return <s-badge>Pro</s-badge>;
}

/** Lite のとき Pro 専用セクションをグレーアウト＋編集不可にするラッパー */
function ProSectionWrapper({ isPro, children }) {
  const { t } = useI18n();
  if (isPro) return children;
  return (
    <div style={{ position: "relative" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(240, 240, 240, 0.82)",
          zIndex: 10,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          paddingTop: 48,
          borderRadius: 12,
          pointerEvents: "auto",
        }}
      >
        <span
          style={{
            background: "#6d7175",
            color: "#fff",
            padding: "8px 16px",
            borderRadius: 6,
            fontSize: 14,
            fontWeight: 500,
          }}
        >
          {t("locations.proOnly")}
        </span>
      </div>
      <div style={{ pointerEvents: "none", userSelect: "none" }}>{children}</div>
    </div>
  );
}

export default function LocationsConfigPage() {
  const { t } = useI18n();
  const loaderData = useLoaderData();
  const outletContext = useOutletContext();
  const shopPlan = outletContext?.shopPlan ?? null;
  const isPro = shopPlan?.distribution === "inhouse" || shopPlan?.plan === "pro";
  const {
    rows: initialRows,
    shopId,
    sortMode: initialSortMode,
    pinnedLocationId: initialPinnedLocationId,
    regionGroups: initialRegionGroups,
    future: initialFuture,
    locationsMode: initialLocationsMode,
    usePublicName: initialUsePublicName,
  } = loaderData;
  const fetcher = useFetcher();
  const revalidator = useRevalidator();
  const [rows, setRows] = useState(initialRows);
  const [sortMode, setSortMode] = useState(initialSortMode);
  const [pinnedLocationId, setPinnedLocationId] = useState(initialPinnedLocationId);
  const [regionGroups, setRegionGroups] = useState(initialRegionGroups || []);
  const [future, setFuture] = useState(initialFuture || defaultFuture);
  const [locationsMode, setLocationsMode] = useState(initialLocationsMode || "all");
  const [usePublicName, setUsePublicName] = useState(
    typeof initialUsePublicName === "boolean" ? initialUsePublicName : true
  );
  const justSavedRef = useRef(false);
  const lastHandledSaveRef = useRef(null);
  const tableScrollRef = useRef(null);

  /** 横スクロール領域でホイールの横方向を吸収し、ブラウザの戻る／進むに取られないようにする */
  const handleTableScrollWheel = (e) => {
    const el = tableScrollRef.current;
    if (!el || e.deltaX === 0) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const canScrollLeft = scrollLeft > 0;
    const canScrollRight = scrollLeft < scrollWidth - clientWidth - 1;
    if ((e.deltaX < 0 && canScrollRight) || (e.deltaX > 0 && canScrollLeft)) {
      e.preventDefault();
      el.scrollLeft += e.deltaX;
    }
  };

  const isDirty = useMemo(
    () =>
      JSON.stringify(rows) !== JSON.stringify(initialRows) ||
      sortMode !== initialSortMode ||
      (pinnedLocationId || "") !== (initialPinnedLocationId || "") ||
      JSON.stringify(regionGroups) !== JSON.stringify(initialRegionGroups || []) ||
      JSON.stringify(future) !== JSON.stringify(initialFuture || defaultFuture) ||
      locationsMode !== (initialLocationsMode || "all") ||
      usePublicName !==
        (typeof initialUsePublicName === "boolean" ? initialUsePublicName : true),
    [
      rows,
      initialRows,
      sortMode,
      initialSortMode,
      pinnedLocationId,
      initialPinnedLocationId,
      regionGroups,
      initialRegionGroups,
      future,
      initialFuture,
      locationsMode,
      initialLocationsMode,
      usePublicName,
      initialUsePublicName,
    ]
  );

  const saving = fetcher.state !== "idle";
  const saveOk = fetcher.data && fetcher.data.ok === true;
  const saveErr =
    fetcher.data && fetcher.data.ok === false
      ? fetcher.data.errorKey
        ? [t(fetcher.data.errorKey), ...(fetcher.data.errorDetails || [])].join(" ")
        : fetcher.data.error
      : null;
  // 保存できたら、保存のたびにトーストを出す（7章。同じ文でも fetcher.data が変わるたびに出す）
  const savedMessage = fetcher.state === "idle" && saveOk ? t("locations.toast.saved") : null;

  // 保存成功は「同じレスポンス」に対して1回だけ処理（毎回の再レンダーで繰り返さない）
  useEffect(() => {
    if (!saveOk || !fetcher.data) return;
    if (lastHandledSaveRef.current === fetcher.data) return;
    lastHandledSaveRef.current = fetcher.data;
    justSavedRef.current = true;
    revalidator.revalidate();
  }, [saveOk, fetcher.data, revalidator]);

  // 保存後に revalidate で loaderData が更新されたときだけ state を同期
  useEffect(() => {
    if (!justSavedRef.current) return;
    justSavedRef.current = false;
    setRows(loaderData.rows);
    setSortMode(loaderData.sortMode);
    setPinnedLocationId(loaderData.pinnedLocationId);
    setRegionGroups(loaderData.regionGroups || []);
    setFuture(loaderData.future || defaultFuture);
    setLocationsMode(loaderData.locationsMode || "all");
    setUsePublicName(
      typeof loaderData.usePublicName === "boolean" ? loaderData.usePublicName : true
    );
  }, [loaderData]);

  // 保存直後にユーザーが再編集した場合は、後から届いた initialRows で上書きしない
  useEffect(() => {
    if (isDirty) justSavedRef.current = false;
  }, [isDirty]);

  const handleDiscard = () => {
    setRows(initialRows);
    setSortMode(initialSortMode);
    setPinnedLocationId(initialPinnedLocationId);
    setRegionGroups(initialRegionGroups || []);
    setFuture(initialFuture || defaultFuture);
    setLocationsMode(initialLocationsMode || "all");
    setUsePublicName(
      typeof initialUsePublicName === "boolean" ? initialUsePublicName : true
    );
  };

  const handleSave = () => {
    // Lite のときは Pro 専用項目を保存しない（OFF で送る）
    const formFuture = isPro
      ? future
      : {
          ...future,
          groupByRegion: false,
          regionAccordionEnabled: false,
          nearbyFirstEnabled: false,
          nearbyOtherCollapsible: false,
          nearbyHeading: "",
          nearbyOtherHeading: "",
          nearbyIntroMessage: "",
          nearbyLoadingMessage: "",
          nearbyUnavailableMessage: "",
          nearbyNotFoundMessage: "",
          orderPickModalCartLabel: "",
          orderPickModalContinueLabel: "",
          showOrderPickButton: false,
          orderPickButtonLabel: DEFAULT_TEXTS.orderPick.buttonLabel,
          orderPickAddingLabel: "",
          orderPickAddedLabel: DEFAULT_TEXTS.orderPick.addedLabel,
          orderPickOutOfStockLabel: "Sold Out",
          orderPickModalTitle: DEFAULT_TEXTS.orderPick.modalTitle,
          orderPickModalBody: DEFAULT_TEXTS.orderPick.modalBody,
          orderPickRedirectToCheckout: false,
        };
    const formData = new FormData();
    formData.set("shopId", shopId);
    formData.set("sort_mode", sortMode);
    formData.set("locationsMode", locationsMode);
    formData.set("usePublicName", usePublicName ? "on" : "");
    if (pinnedLocationId) formData.set("pinnedLocationId", pinnedLocationId);
    formData.set("region_groups_json", JSON.stringify(regionGroups));
    formData.set("future_group_by_region", formFuture.groupByRegion ? "on" : "");
    formData.set("future_region_accordion", formFuture.regionAccordionEnabled ? "on" : "");
    formData.set("future_nearby_first", formFuture.nearbyFirstEnabled ? "on" : "");
    formData.set("future_nearby_other_collapsible", formFuture.nearbyOtherCollapsible ? "on" : "");
    formData.set("future_nearby_heading", formFuture.nearbyHeading || "");
    formData.set("future_nearby_other_heading", formFuture.nearbyOtherHeading || "");
    formData.set("future_nearby_intro_message", formFuture.nearbyIntroMessage || "");
    formData.set("future_nearby_loading_message", formFuture.nearbyLoadingMessage || "");
    formData.set("future_nearby_unavailable_message", formFuture.nearbyUnavailableMessage || "");
    formData.set("future_nearby_not_found_message", formFuture.nearbyNotFoundMessage || "");
    formData.set("future_order_pick_modal_cart_label", formFuture.orderPickModalCartLabel || "");
    formData.set("future_order_pick_modal_continue_label", formFuture.orderPickModalContinueLabel || "");
    formData.set("future_show_order_pick_button", formFuture.showOrderPickButton ? "on" : "");
    formData.set("future_order_pick_button_label", formFuture.orderPickButtonLabel || DEFAULT_TEXTS.orderPick.buttonLabel);
    formData.set("future_order_pick_adding_label", formFuture.orderPickAddingLabel ?? "");
    formData.set("future_order_pick_added_label", formFuture.orderPickAddedLabel || DEFAULT_TEXTS.orderPick.addedLabel);
    formData.set("future_order_pick_out_of_stock_label", formFuture.orderPickOutOfStockLabel || "Sold Out");
    formData.set("future_order_pick_modal_title", formFuture.orderPickModalTitle ?? DEFAULT_TEXTS.orderPick.modalTitle);
    formData.set("future_order_pick_modal_body", formFuture.orderPickModalBody ?? DEFAULT_TEXTS.orderPick.modalBody);
    formData.set("future_order_pick_redirect_to_checkout", formFuture.orderPickRedirectToCheckout ? "on" : "");
    formData.set("future_region_unset_label", formFuture.regionUnsetLabel || DEFAULT_TEXTS.regionUnsetLabel);
    formData.set("future_show_location_links", formFuture.showLocationLinks ? "on" : "");
    rows.forEach((r) => {
      formData.append("locationId", r.locationId);
      formData.append("publicName", r.publicName || "");
      formData.append("sortOrder", String(r.sortOrder));
      // Lite のときはエリア・近隣除外は保存しない（Pro 専用のため空で送る）
      formData.append("regionGroupId", isPro ? (r.locationId === pinnedLocationId ? "" : (r.regionGroupId || "")) : "");
      formData.append("linkUrl", r.linkUrl || "");
      if (r.enabled) formData.append("enabledLocationId", r.locationId);
      if (isPro && r.excludeFromNearby) formData.append("excludeFromNearbyLocationId", r.locationId);
    });
    fetcher.submit(formData, { method: "post" });
  };

  const addRegionGroup = () => {
    setRegionGroups((prev) => {
      const maxOrder = prev.length === 0 ? 0 : Math.max(...prev.map((g) => g.sortOrder ?? 0));
      return [...prev, { id: "rg-" + Date.now(), name: DEFAULT_TEXTS.newRegionName, sortOrder: maxOrder + 1 }];
    });
  };
  const updateRegionGroup = (id, name) => {
    setRegionGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name } : g)));
  };
  const updateRegionGroupSortOrder = (id, value) => {
    const v = parseInt(value, 10);
    if (!Number.isFinite(v) || v < 1) return;
    setRegionGroups((prev) =>
      prev
        .map((g) => (g.id === id ? { ...g, sortOrder: v } : g))
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    );
  };
  const removeRegionGroup = (id) => {
    setRegionGroups((prev) => prev.filter((g) => g.id !== id));
    setRows((prev) => prev.map((r) => (r.regionGroupId === id ? { ...r, regionGroupId: "" } : r)));
  };
  const moveRegionGroupUp = (index) => {
    if (index <= 0) return;
    setRegionGroups((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next.map((g, i) => ({ ...g, sortOrder: i + 1 }));
    });
  };
  const moveRegionGroupDown = (index) => {
    if (index < 0 || index >= regionGroups.length - 1) return;
    setRegionGroups((prev) => {
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next.map((g, i) => ({ ...g, sortOrder: i + 1 }));
    });
  };

  const updateRow = (locationId, patch) => {
    setRows((prev) =>
      prev.map((r) =>
        r.locationId === locationId ? { ...r, ...patch } : r
      )
    );
  };
  const updateRowRegionGroup = (locationId, regionGroupId) => {
    updateRow(locationId, { regionGroupId: regionGroupId || "" });
  };

  const moveRowUp = (locationId) => {
    setRows((prev) => {
      const index = prev.findIndex((r) => r.locationId === locationId);
      if (index <= 0) return prev;
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next.map((r, i) => ({ ...r, sortOrder: i + 1 }));
    });
  };

  const moveRowDown = (locationId) => {
    setRows((prev) => {
      const index = prev.findIndex((r) => r.locationId === locationId);
      if (index < 0 || index >= prev.length - 1) return prev;
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next.map((r, i) => ({ ...r, sortOrder: i + 1 }));
    });
  };

  // 画面の上のお知らせ枠は 1 つだけ（5章）。保存の失敗だけを出す
  const notice = saveErr ? { heading: t("locations.error.heading"), body: saveErr } : null;

  // future（エリア・近隣・店舗受け取り・リンク）の欄の書き換え（state の形はこれまでと同じ）
  const setFutureText = (key) => (e) => setFuture((f) => ({ ...f, [key]: e.target.value }));
  const setFutureCheck = (key) => (e) => setFuture((f) => ({ ...f, [key]: e.target.checked }));

  return (
    <s-page heading={t("locations.heading")}>
      {/* 保存は Shopify の保存の帯（7章）。変更があるときだけ上に「保存」「破棄」を出す。送る中身は handleSave のまま */}
      <AppSaveBar id="locations-save-bar" open={isDirty || saving}>
        <button variant="primary" onClick={handleSave} disabled={saving} loading={saving ? "" : undefined}>{t("locations.save")}</button>
        <button onClick={handleDiscard} disabled={saving}>{t("locations.discard")}</button>
      </AppSaveBar>
      <SuccessToast message={savedMessage} trigger={fetcher.data} />
      <div className="Admin-body">
        {notice ? (
          <StatusBanner tone="critical" heading={notice.heading}>
            {notice.body}
          </StatusBanner>
        ) : null}

        <AdminBlock
          title={t("locations.visibility.title")}
          description={t("locations.visibility.description")}
        >
          <label>
            {t("locations.visibility.label")}
            <select value={locationsMode} onChange={(e) => setLocationsMode(e.target.value)}>
              <option value="all">{t("locations.option.all")}</option>
              <option value="online_only">{t("locations.option.online_only")}</option>
              <option value="custom_from_app">{t("locations.option.custom_from_app")}</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={!!usePublicName} onChange={(e) => setUsePublicName(e.target.checked)} />
            {t("locations.visibility.usePublicName")}
          </label>
          <p className="Admin-note">{t("locations.note.1")}</p>
        </AdminBlock>

        <AdminBlock
          title={t("locations.sort.title")}
          description={t("locations.sort.description")}
        >
          <label>
            {t("locations.sort.label")}
            <select value={sortMode} onChange={(e) => setSortMode(e.target.value)}>
              <option value="none">{t("locations.option.none")}</option>
              <option value="location_name_asc">{t("locations.option.location_name_asc")}</option>
              <option value="quantity_desc">{t("locations.option.quantity_desc")}</option>
              <option value="quantity_asc">{t("locations.option.quantity_asc")}</option>
              <option value="in_stock_first">{t("locations.option.in_stock_first")}</option>
              <option value="store_pickup_first">{t("locations.option.store_pickup_first")}</option>
              <option value="shipping_first">{t("locations.option.shipping_first")}</option>
              <option value="local_delivery_first">{t("locations.option.local_delivery_first")}</option>
            </select>
          </label>
          <p className="Admin-note">{t("locations.note.2")}</p>
        </AdminBlock>

        {/* Pro だけの区分（公開版の Lite）は、今までどおり灰色の幕で止める（ルールに形が無いので変えない。docs/UI_INVENTORY.md 5 節） */}
        <ProSectionWrapper isPro={isPro}>
          <AdminBlock
            title={<>{t("locations.region.title")} <ProBadge /></>}
            description={t("locations.region.description")}
            action={
              <button type="button" className="Admin-secondary" onClick={addRegionGroup}>
                <s-icon type="plus" />
                {t("locations.region.add")}
              </button>
            }
          >
            <label>
              <input type="checkbox" checked={!!future.groupByRegion} onChange={setFutureCheck("groupByRegion")} />
              {t("locations.region.enable")}
            </label>
            <label>
              <input type="checkbox" checked={!!future.regionAccordionEnabled} onChange={setFutureCheck("regionAccordionEnabled")} />
              {t("locations.region.collapse")}
            </label>
            <label>
              {t("locations.region.unsetHeading")}
              <input
                type="text"
                value={future.regionUnsetLabel || DEFAULT_TEXTS.regionUnsetLabel}
                onChange={(e) => setFuture((f) => ({ ...f, regionUnsetLabel: e.target.value.trim() || DEFAULT_TEXTS.regionUnsetLabel }))}
                placeholder={DEFAULT_TEXTS.regionUnsetLabel}
              />
            </label>
            <p className="Admin-note">{t("locations.note.3")}</p>
            {regionGroups.length > 0 ? (
              <EditTable
                columns={[
                  { label: t("locations.region.name"), width: "minmax(120px, 1fr)" },
                  { label: t("locations.col.sortOrder"), width: "auto" },
                  { label: "", width: "auto" },
                ]}
              >
                {regionGroups.map((g, index) => (
                  <EditRow key={g.id}>
                    <EditCell label={t("locations.region.name")} wide>
                      <input type="text" aria-label={t("locations.region.name")} value={g.name} onChange={(e) => updateRegionGroup(g.id, e.target.value)} />
                    </EditCell>
                    <EditCell label={t("locations.col.sortOrder")}>
                      <span className="Admin-row-actions">
                        <input
                          type="number"
                          min={1}
                          aria-label={t("locations.col.sortOrder")}
                          value={g.sortOrder ?? index + 1}
                          onChange={(e) => updateRegionGroupSortOrder(g.id, e.target.value)}
                          style={{ width: 64 }}
                        />
                        <MoveIconButton label={t("locations.moveUp")} direction="up" onClick={() => moveRegionGroupUp(index)} disabled={index === 0} />
                        <MoveIconButton label={t("locations.moveDown")} direction="down" onClick={() => moveRegionGroupDown(index)} disabled={index === regionGroups.length - 1} />
                      </span>
                    </EditCell>
                    <EditCell label="" end>
                      <DeleteIconButton label={t("locations.region.delete", { name: g.name })} onClick={() => removeRegionGroup(g.id)} />
                    </EditCell>
                  </EditRow>
                ))}
              </EditTable>
            ) : (
              <p className="Admin-note">{t("locations.note.4")}</p>
            )}
          </AdminBlock>
        </ProSectionWrapper>

        <ProSectionWrapper isPro={isPro}>
          <AdminBlock
            title={<>{t("locations.nearby.title")} <ProBadge /></>}
            description={t("locations.nearby.description")}
          >
            <label>
              <input type="checkbox" checked={!!future.nearbyFirstEnabled} onChange={setFutureCheck("nearbyFirstEnabled")} />
              {t("locations.nearby.enable")}
            </label>
            <label>
              {t("locations.nearby.heading")}
              <input type="text" value={future.nearbyHeading ?? ""} onChange={setFutureText("nearbyHeading")} placeholder={DEFAULT_TEXTS.nearby.heading} />
            </label>
            <p className="Admin-note">{t("locations.note.5")}</p>
            <label>
              {t("locations.nearby.otherHeading")}
              <input type="text" value={future.nearbyOtherHeading ?? ""} onChange={setFutureText("nearbyOtherHeading")} placeholder={t("locations.nearby.otherHeadingPlaceholder")} />
            </label>
            <p className="Admin-note">{t("locations.note.6")}</p>
            <label>
              {t("locations.nearby.intro")}
              <input type="text" value={future.nearbyIntroMessage ?? ""} onChange={setFutureText("nearbyIntroMessage")} placeholder={DEFAULT_TEXTS.nearby.introMessage} />
            </label>
            <label>
              {t("locations.nearby.loading")}
              <input type="text" value={future.nearbyLoadingMessage ?? ""} onChange={setFutureText("nearbyLoadingMessage")} placeholder={DEFAULT_TEXTS.nearby.loadingMessage} />
            </label>
            <label>
              {t("locations.nearby.unavailable")}
              <input type="text" value={future.nearbyUnavailableMessage ?? ""} onChange={setFutureText("nearbyUnavailableMessage")} placeholder={DEFAULT_TEXTS.nearby.unavailableMessage} />
            </label>
            <label>
              {t("locations.nearby.notFound")}
              <input type="text" value={future.nearbyNotFoundMessage ?? ""} onChange={setFutureText("nearbyNotFoundMessage")} placeholder={DEFAULT_TEXTS.nearby.notFoundMessage} />
            </label>
            <p className="Admin-note">{t("locations.note.7")}</p>
          </AdminBlock>
        </ProSectionWrapper>

        <ProSectionWrapper isPro={isPro}>
          <AdminBlock
            title={<>{t("locations.orderPick.title")} <ProBadge /></>}
            description={t("locations.orderPick.description")}
          >
            <label>
              <input type="checkbox" checked={!!future.showOrderPickButton} onChange={setFutureCheck("showOrderPickButton")} />
              {t("locations.orderPick.enable")}
            </label>
            <label>
              {t("locations.orderPick.buttonLabel")}
              <input type="text" value={future.orderPickButtonLabel} onChange={setFutureText("orderPickButtonLabel")} placeholder={DEFAULT_TEXTS.orderPick.buttonLabel} />
            </label>
            <label>
              {t("locations.orderPick.addingLabel")}
              <input type="text" value={future.orderPickAddingLabel} onChange={setFutureText("orderPickAddingLabel")} placeholder={t("locations.orderPick.addingPlaceholder")} />
            </label>
            <label>
              {t("locations.orderPick.addedLabel")}
              <input type="text" value={future.orderPickAddedLabel} onChange={setFutureText("orderPickAddedLabel")} placeholder={DEFAULT_TEXTS.orderPick.addedLabel} />
            </label>
            <label>
              {t("locations.orderPick.outOfStockLabel")}
              <input type="text" value={future.orderPickOutOfStockLabel} onChange={setFutureText("orderPickOutOfStockLabel")} placeholder="Sold Out" />
            </label>
            <label>
              {t("locations.orderPick.modalTitle")}
              <input type="text" value={future.orderPickModalTitle} onChange={setFutureText("orderPickModalTitle")} placeholder={DEFAULT_TEXTS.orderPick.modalTitle} />
            </label>
            <p className="Admin-note">{t("locations.note.count", { count: "{count}" })}</p>
            <label>
              {t("locations.orderPick.modalBody")}
              <textarea
                rows={3}
                value={future.orderPickModalBody}
                onChange={setFutureText("orderPickModalBody")}
                placeholder={DEFAULT_TEXTS.orderPick.modalBody}
              />
            </label>
            <label>
              {t("locations.orderPick.modalCart")}
              <input type="text" value={future.orderPickModalCartLabel ?? ""} onChange={setFutureText("orderPickModalCartLabel")} placeholder={DEFAULT_TEXTS.orderPick.modalCartLabel} />
            </label>
            <label>
              {t("locations.orderPick.modalContinue")}
              <input type="text" value={future.orderPickModalContinueLabel ?? ""} onChange={setFutureText("orderPickModalContinueLabel")} placeholder={DEFAULT_TEXTS.orderPick.modalContinueLabel} />
            </label>
            <p className="Admin-note">{t("locations.note.8")}</p>
            <label>
              <input type="checkbox" checked={!!future.orderPickRedirectToCheckout} onChange={setFutureCheck("orderPickRedirectToCheckout")} />
              {t("locations.orderPick.redirect")}
            </label>
          </AdminBlock>
        </ProSectionWrapper>

        <AdminBlock
          title={t("locations.link.title")}
          description={t("locations.link.description")}
        >
          <label>
            <input type="checkbox" checked={!!future.showLocationLinks} onChange={setFutureCheck("showLocationLinks")} />
            {t("locations.link.enable")}
          </label>
          <p className="Admin-note">{t("locations.note.9")}</p>
        </AdminBlock>

        <AdminBlock
          wide
          title={t("locations.list.title")}
          description={t("locations.list.description")}
        >
          {/* PC は表、スマホは 1 件 1 枚のカード（8章）。入りきらない PC の表だけ横にスクロールする */}
          <div className="History-scroll" ref={tableScrollRef} onWheel={handleTableScrollWheel}>
            <table className="History-table">
              <thead>
                <tr>
                  <th>{t("locations.col.name")}</th>
                  <th>{t("locations.col.publicName")}</th>
                  <th>{t("locations.col.region")}</th>
                  <th>{t("locations.col.sortOrder")}</th>
                  <th>
                    {t("locations.col.pinned")}
                    {pinnedLocationId ? (
                      <>
                        {" "}
                        <button type="button" className="Admin-tertiary" onClick={() => setPinnedLocationId(null)}>
                          {t("locations.col.unpin")}
                        </button>
                      </>
                    ) : null}
                  </th>
                  <th>{t("locations.col.visible")}</th>
                  <th title={t("locations.col.excludeNearbyHint")}>{t("locations.col.excludeNearby")}</th>
                  <th title={t("locations.col.linkHint")}>{t("locations.col.link")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.locationId}>
                    <td data-label={t("locations.col.name")} className="History-text">
                      <div>
                        <div>{row.shopifyName}</div>
                        {(row.hasShipping || row.hasLocalDelivery || row.storePickupEnabled) && (
                          <div className="Admin-note">
                            {[
                              row.hasShipping && t("locations.capability.shipping"),
                              row.hasLocalDelivery && t("locations.capability.localDelivery"),
                              row.storePickupEnabled && t("locations.capability.storePickup"),
                            ].filter(Boolean).join(t("locations.capability.separator"))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td data-label={t("locations.col.publicName")} className="History-text">
                      <input
                        aria-label={t("locations.aria.publicName", { name: row.shopifyName })}
                        value={row.publicName}
                        onChange={(e) => updateRow(row.locationId, { publicName: e.target.value })}
                      />
                    </td>
                    <td data-label={t("locations.col.region")} className="History-text">
                      {!isPro ? (
                        <span className="Admin-note" title={t("locations.proChangeHint")}>
                          {row.regionGroupId
                            ? (regionGroups.find((g) => g.id === row.regionGroupId)?.name ?? "—")
                            : "—"}
                        </span>
                      ) : row.locationId === pinnedLocationId ? (
                        <span className="Admin-note">{t("locations.region.pinnedNote")}</span>
                      ) : (
                        <select
                          aria-label={t("locations.aria.region", { name: row.shopifyName })}
                          value={row.regionGroupId || ""}
                          onChange={(e) => updateRowRegionGroup(row.locationId, e.target.value)}
                        >
                          <option value="">{t("locations.region.none")}</option>
                          {regionGroups.map((g) => (
                            <option key={g.id} value={g.id}>{g.name}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td data-label={t("locations.col.sortOrder")} className="History-keep">
                      <span className="Admin-row-actions">
                        <input
                          type="number"
                          min={1}
                          aria-label={t("locations.aria.sortOrder", { name: row.shopifyName })}
                          value={row.sortOrder}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (!Number.isFinite(v) || v < 1) return;
                            setRows((prev) =>
                              prev
                                .map((r) =>
                                  r.locationId === row.locationId ? { ...r, sortOrder: v } : r
                                )
                                .sort((a, b) => a.sortOrder - b.sortOrder)
                            );
                          }}
                          style={{ width: 64, marginTop: 0 }}
                        />
                        <MoveIconButton label={t("locations.moveUp")} direction="up" onClick={() => moveRowUp(row.locationId)} disabled={index === 0} />
                        <MoveIconButton label={t("locations.moveDown")} direction="down" onClick={() => moveRowDown(row.locationId)} disabled={index === rows.length - 1} />
                      </span>
                    </td>
                    <td data-label={t("locations.col.pinned")} className="History-keep">
                      <input
                        type="radio"
                        name="pinnedLocationId"
                        aria-label={t("locations.aria.pin", { name: row.shopifyName })}
                        value={row.locationId}
                        checked={pinnedLocationId === row.locationId}
                        onChange={() => setPinnedLocationId(row.locationId)}
                      />
                    </td>
                    <td data-label={t("locations.col.visible")} className="History-keep">
                      <input
                        type="checkbox"
                        aria-label={t("locations.aria.visible", { name: row.shopifyName })}
                        checked={row.enabled}
                        onChange={(e) => updateRow(row.locationId, { enabled: e.target.checked })}
                      />
                    </td>
                    <td data-label={t("locations.col.excludeNearby")} className="History-keep">
                      {!isPro ? (
                        <span className="Admin-note" title={t("locations.proChangeHint")}>
                          {row.excludeFromNearby ? t("locations.on") : "—"}
                        </span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={t("locations.aria.excludeNearby", { name: row.shopifyName })}
                          checked={!!row.excludeFromNearby}
                          onChange={(e) => updateRow(row.locationId, { excludeFromNearby: e.target.checked })}
                        />
                      )}
                    </td>
                    <td data-label={t("locations.col.link")} className="History-text">
                      <input
                        type="text"
                        aria-label={t("locations.aria.link", { name: row.shopifyName })}
                        value={row.linkUrl ?? ""}
                        onChange={(e) => updateRow(row.locationId, { linkUrl: e.target.value })}
                        placeholder={t("locations.link.placeholder")}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminBlock>
      </div>
    </s-page>
  );
}
