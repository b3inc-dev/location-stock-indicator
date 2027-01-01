/**
 * 管理画面用の常時表示ナビゲーション（POS Stock / POS Receipt と同様）。
 * s-app-nav が表示されない環境でもメニューを提供する。
 * 見た目は共通の部品（admin-ui.tsx の AppNavBarView）。選択中は灰色の角丸、スマホは1行の横スライド（UI ルール v1.1 3章）。
 * 共通の CSS（AdminStyle）は、レイアウトで1回だけ描かれるこのメニューと一緒に描く（13章）。
 */
import { useLocation } from "react-router";
import { AdminStyle, AppNavBarView } from "./admin-ui";
import { useI18n } from "../i18n/I18nContext";

export function AppNavBar({ shopPlan }) {
  const location = useLocation();
  const { t } = useI18n();
  const search = location.search || "";
  const showPlanLink = shopPlan?.distribution === "public";
  const showAnalyticsLink = !!shopPlan?.features?.analytics;

  const items = [
    { path: "/app/locations", label: t("nav.locations") },
    { path: "/app/settings", label: t("nav.settings") },
  ];
  if (showAnalyticsLink) {
    items.push({ path: "/app/analytics", label: t("nav.analytics") });
  }
  if (showPlanLink) {
    items.push({ path: "/app/plan", label: t("nav.plan") });
  }

  return (
    <>
      <AdminStyle />
      <AppNavBarView items={items} pathname={location.pathname} search={search} />
    </>
  );
}
