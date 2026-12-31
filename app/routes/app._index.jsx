// app/routes/app._index.jsx

import { useLoaderData, useOutletContext } from "react-router";
import { PrimaryLink, SecondaryLink } from "../components/admin-ui";
import { authenticate } from "../shopify.server";
import { useI18n } from "../i18n/I18nContext";
import { themeEditorAddBlockUrl } from "../utils/themeEditorLink";

/**
 * Home 画面用 loader
 * - セッション確認（未ログインなら Shopify 側へリダイレクト）
 * - shop ドメインだけ UI に渡しておく（表示に使いたいとき用）
 */
export async function loader({ request }) {
  const { session } = await authenticate.admin(request);

  return {
    shop: session.shop, // 例: "location-stock-indicator.myshopify.com"
    // テーマエディタで商品ページにブロックを足すリンク用（公開してよい client_id。秘密ではない）
    apiKey: process.env.SHOPIFY_API_KEY || "",
  };
}

/** 手順のカード（形2の左）。見出し・1〜2文・ボタン */
function StepCard({ title, description, action }) {
  return (
    <section className="Admin-home-card">
      <div className="Admin-title">{title}</div>
      <p className="Admin-note" style={{ margin: "0 0 12px" }}>{description}</p>
      {action}
    </section>
  );
}

/**
 * 配送プロファイルの案内カード（ロケーション設定の下に表示）
 * 「配送できる」「ローカルデリバリーできる」は Shopify の配送設定で決まる旨と、配送設定を開くボタン
 */
function DeliveryProfileCard({ shop }) {
  const { t } = useI18n();
  const deliverySettingsUrl = shop ? `https://${shop}/admin/settings/shipping` : null;
  return (
    <section className="Admin-home-card">
      <div className="Admin-title">{t("home.delivery.title")}</div>
      <p className="Admin-note" style={{ margin: "0 0 8px" }}>
        {t("home.delivery.body1")}
      </p>
      <p className="Admin-note" style={{ margin: "0 0 12px" }}>
        {t("home.delivery.body2")}
      </p>
      {deliverySettingsUrl && (
        <a href={deliverySettingsUrl} target="_blank" rel="noopener noreferrer" className="Admin-secondary">
          {t("home.delivery.open")}
        </a>
      )}
    </section>
  );
}

/**
 * /app の Home 画面（UI ルールの形2: 左に手順、右に要約。スマホでは要約が上）
 */
export default function AppIndex() {
  const { shop, apiKey } = useLoaderData();
  const addBlockUrl = themeEditorAddBlockUrl(shop, apiKey);
  const { t } = useI18n();
  const outletContext = useOutletContext();
  const shopPlan = outletContext?.shopPlan ?? null;
  const distribution = shopPlan?.distribution;
  const plan = shopPlan?.plan;
  const locationsCount = shopPlan?.locationsCount ?? 0;
  const isDevelopmentStore = shopPlan?.isDevelopmentStore ?? false;
  const isInhouse = distribution === "inhouse";
  const showBillingNote = !isInhouse && isDevelopmentStore;
  // 主ボタン（黒）は 1 画面に 1 つ（4章）。プランを選ぶ前はプランの選択、選んだあとはロケーション設定
  const needsPlan = !isInhouse && !plan;

  const planLabel =
    plan === "pro"
      ? "Pro"
      : plan === "lite"
        ? t("home.plan.lite")
        : t("home.plan.none");

  return (
    <s-page heading={t("home.heading")}>
      <div className="Admin-body">
        <div className="Admin-home">
          <div className="Admin-home-main">
            <StepCard
              title={t("home.step1.title")}
              description={t("home.step1.description")}
              action={
                needsPlan
                  ? <SecondaryLink to="/app/locations">{t("home.step1.open")}</SecondaryLink>
                  : <PrimaryLink to="/app/locations">{t("home.step1.open")}</PrimaryLink>
              }
            />
            <DeliveryProfileCard shop={shop} />
            <StepCard
              title={t("home.step2.title")}
              description={t("home.step2.description")}
              action={<SecondaryLink to="/app/settings">{t("home.step2.open")}</SecondaryLink>}
            />
            {addBlockUrl && (
              <StepCard
                title={t("home.step3.title")}
                description={t("home.step3.description")}
                action={
                  <a href={addBlockUrl} target="_top" className="Admin-secondary">
                    {t("home.step3.open")}
                  </a>
                }
              />
            )}
          </div>
          <div className="Admin-home-side">
            <section className="Admin-home-card">
              <div className="Admin-kicker">{t("home.plan.kicker")}</div>
              <div className="Admin-figure" style={{ marginBottom: 8 }}>{planLabel}</div>
              {!isInhouse && !plan && <PrimaryLink to="/app/plan">{t("home.plan.choose")}</PrimaryLink>}
              {!isInhouse && plan === "lite" && (
                <>
                  <p className="Admin-note" style={{ margin: "0 0 8px" }}>{t("home.plan.liteUpsell")}</p>
                  <SecondaryLink to="/app/plan">{t("home.plan.view")}</SecondaryLink>
                </>
              )}
              {isInhouse && <p className="Admin-note" style={{ margin: 0 }}>{t("home.plan.allFeatures")}</p>}
              {showBillingNote && (
                <p className="Admin-note" style={{ margin: "8px 0 0" }}>{t("home.plan.devStoreFree")}</p>
              )}
            </section>

            <section className="Admin-home-card">
              <div className="Admin-kicker">{t("home.locations.kicker")}</div>
              <span className="Admin-figure">{locationsCount}</span>
              <span className="Admin-note" style={{ marginLeft: 4 }}>{t("home.locations.unit")}</span>
            </section>
          </div>
        </div>
      </div>
    </s-page>
  );
}
