// app/routes/app.jsx

import { useState } from "react";
import { Outlet, redirect, useLoaderData, useNavigation, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { AppNavBar } from "../components/AppNavBar";
import { LoadingIndicator } from "../components/admin-ui";
import { I18nProvider } from "../i18n/I18nContext";
import { createT, localeSource, resolveLocale } from "../i18n/index.js";
import { getShopPlan } from "../utils/shopPlan.server.js";
import { ensureOfflineAccessTokenFresh } from "../utils/refresh-offline-session.js";
import {
  isExpiringTokenMigrationEnabled,
  migrateOfflineSessionOnAdmin,
} from "../utils/offlineTokenMigration.js";

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  // 期限の無い古いオフライントークンなら、期限付きに移す（スイッチ EXPIRING_TOKEN_MIGRATION・既定オフ）。
  // 移したあとは session の中のトークンも新しいものになるので、下の admin の呼び出しはそのまま使える。
  await migrateOfflineSessionOnAdmin(session, {
    enabled: isExpiringTokenMigrationEnabled(),
    ensureFresh: (s) => ensureOfflineAccessTokenFresh(s),
  });
  // 管理画面のレイアウトだけが Pro の従量（App Events API）の報告を頼む（待たない。1 請求期間 1 回）
  const shopPlan = await getShopPlan(admin, session?.shop, { reportUsage: true });

  const url = new URL(request.url);
  const path = url.pathname;
  const isPlanOrHome =
    path === "/app" || path === "/app/plan" || path.startsWith("/app/plan?");

  // 公開アプリで契約を読めなかった: 未契約とは言わず、料金プランの画面で「確認できませんでした」を出す（fail-closed）
  if (shopPlan.planCheckFailed && !isPlanOrHome) {
    return redirect("/app/plan?check_failed=1");
  }

  // 公開アプリでプラン未選択: ホームと料金プラン以外は選択を促す（無料開放しない）
  if (shopPlan.planRequired && !isPlanOrHome) {
    return redirect("/app/plan?required=1");
  }

  // ロケーション数とプランが一致していない場合は、ホームと料金プラン以外へはアクセスさせずプラン変更を促す
  if (shopPlan.locationPlanMismatch && !isPlanOrHome) {
    return redirect("/app/plan?mismatch=1");
  }

  // 管理画面の言語（スタッフの言語）。URL の locale、無ければセッションのスタッフの言語。App Bridge は使わない（⑥）。
  const localeParam = localeSource({
    urlLocale: url.searchParams.get("locale"),
    sessionLocale: session?.onlineAccessInfo?.associated_user?.locale,
  });

  // eslint-disable-next-line no-undef
  return { apiKey: process.env.SHOPIFY_API_KEY || "", shopPlan, localeParam };
};

export default function App() {
  const { apiKey, shopPlan, localeParam } = useLoaderData();
  // 最初に開いたときの言語を使い続ける（画面を移って URL に locale が無くても変わらない）
  const [locale] = useState(() => resolveLocale(localeParam));
  const t = createT(locale);
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";
  const showPlanLink = shopPlan?.distribution === "public";
  const showAnalyticsLink = !!shopPlan?.features?.analytics;

  return (
    <AppProvider embedded apiKey={apiKey}>
      <I18nProvider locale={locale}>
        {/* 画面を移る間は Shopify の上端の細い線を出す（13章 LoadingIndicator） */}
        <LoadingIndicator loading={isLoading} />
        <s-app-nav>
          <s-link href="/app/locations">{t("nav.locations")}</s-link>
          <s-link href="/app/settings">{t("nav.settings")}</s-link>
          {showAnalyticsLink && <s-link href="/app/analytics">{t("nav.analytics")}</s-link>}
          {showPlanLink && <s-link href="/app/plan">{t("nav.plan")}</s-link>}
        </s-app-nav>
        {/* 上部メニュー（s-app-nav が表示されない環境用・常に表示） */}
        <AppNavBar shopPlan={shopPlan} />

        <Outlet context={{ shopPlan }} />
      </I18nProvider>
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
