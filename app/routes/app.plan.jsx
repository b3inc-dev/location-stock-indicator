// app/routes/app.plan.jsx - 料金プランページ（プラン選択＋プラン別機能の紹介）POS Stock 同様 UI
import { Form, redirect, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { getShopPlan } from "../utils/shopPlan.server.js";
import { createAppSubscription } from "../utils/billing.js";
import { useI18n } from "../i18n/I18nContext";

const APP_HANDLE = process.env.SHOPIFY_APP_HANDLE || "app";

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const shopPlan = await getShopPlan(admin, session?.shop);

  const storeHandle = session.shop.replace(".myshopify.com", "");
  const pricingPlansUrl = `https://admin.shopify.com/store/${storeHandle}/charges/${APP_HANDLE}/pricing_plans`;
  const url = new URL(request.url);
  const requiredFromQuery = url.searchParams.get("required") === "1";

  return { shopPlan, pricingPlansUrl, requiredFromQuery };
}

/** プラン選択ボタン押下: サブスク作成 → Shopify の承認 URL へリダイレクト */
export async function action({ request }) {
  if (request.method !== "POST") return null;
  const formData = await request.formData();
  const plan = formData.get("plan");
  if (plan !== "lite" && plan !== "pro") return null;

  const { admin, session } = await authenticate.admin(request);
  const shopPlan = await getShopPlan(admin, session?.shop);
  if (shopPlan.distribution === "inhouse") return null;

  const url = new URL(request.url);
  const returnUrl = `${url.origin}${url.pathname}`;
  const { confirmationUrl, userErrors } = await createAppSubscription(admin, plan, returnUrl);
  if (userErrors.length > 0 || !confirmationUrl) {
    return redirect(`${url.pathname}?billingError=1`);
  }
  return redirect(confirmationUrl);
}

export default function PlanPage() {
  const { t } = useI18n();
  const { shopPlan, pricingPlansUrl, requiredFromQuery } = useLoaderData();
  const { plan, locationsCount, distribution, isDevelopmentStore, locationPlanMismatch, maxLocationsForPlan, planRequired } =
    shopPlan ?? {};
  const isInhouse = distribution === "inhouse";
  const showRequiredBanner = Boolean(planRequired || requiredFromQuery);

  if (isInhouse) {
    return (
      <s-page heading={t("plan.heading")}>
        <div style={{ padding: "16px", maxWidth: "600px", margin: "0 16px" }}>
          <div
            style={{
              padding: "16px",
              background: "#fff",
              borderRadius: "8px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
            }}
          >
            <s-text emphasis="bold">{t("plan.inhouse.title")}</s-text>
            <div style={{ marginTop: "8px" }}>
              <s-text tone="subdued" size="small">
                {t("plan.inhouse.body")}
              </s-text>
            </div>
          </div>
        </div>
      </s-page>
    );
  }

  return (
    <s-page heading={t("plan.heading")}>
      <div style={{ padding: "16px", maxWidth: "900px" }}>
        {showRequiredBanner && (
          <div
            style={{
              marginBottom: "16px",
              padding: "16px",
              background: "#eaf4ff",
              border: "1px solid #2c6ecb",
              borderRadius: "8px",
            }}
          >
            <s-text emphasis="bold">{t("plan.required.title")}</s-text>
            <div style={{ marginTop: "8px" }}>
              <s-text size="small">
                {t("plan.required.body")}
              </s-text>
            </div>
          </div>
        )}
        {locationPlanMismatch && maxLocationsForPlan != null && (
          <div
            style={{
              marginBottom: "16px",
              padding: "16px",
              background: "#fff4e5",
              border: "1px solid #e0b252",
              borderRadius: "8px",
            }}
          >
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#202223", marginBottom: "8px" }}>
              {t("plan.mismatch.title")}
            </div>
            <div style={{ fontSize: "14px", color: "#202223", marginBottom: "12px", lineHeight: 1.5 }}>
              {t("plan.mismatch.before")}<strong>{t("plan.mismatch.max", { count: maxLocationsForPlan })}</strong>{t("plan.mismatch.middle")}
              <strong>{locationsCount}</strong>{t("plan.mismatch.after")}
            </div>
            <a
              href={pricingPlansUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-block",
                padding: "10px 20px",
                background: "#2c6ecb",
                color: "#fff",
                borderRadius: "6px",
                fontSize: "14px",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              {t("plan.mismatch.change")}
            </a>
            <div style={{ marginTop: "8px", fontSize: "13px", color: "#6d7175" }}>
              {t("plan.mismatch.reload")}
            </div>
          </div>
        )}

        {isDevelopmentStore && (
          <div
            style={{
              marginBottom: "16px",
              padding: "12px 16px",
              background: "#e3f1df",
              borderRadius: "8px",
              borderLeft: "4px solid #008060",
            }}
          >
            <s-text emphasis="bold">{t("plan.dev.title")}</s-text>
            <div style={{ marginTop: "4px" }}>
              <s-text tone="subdued" size="small">
                {t("plan.dev.body")}
              </s-text>
            </div>
          </div>
        )}

        {/* プラン選択セクション */}
        <div style={{ marginBottom: "32px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <span style={{ fontSize: "18px", fontWeight: 700, color: "#202223" }}>{t("plan.list.title")}</span>
            <span style={{ fontSize: "14px", color: "#6d7175" }}>{t("plan.list.locationsCount", { count: locationsCount })}</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "16px" }}>
            <PlanCard
              planKey="lite"
              name="Lite"
              priceSummary={t("plan.lite.price")}
              priceDetail={t("plan.lite.detail")}
              trial={t("plan.lite.trial")}
              summary={t("plan.lite.summary")}
              isCurrent={plan === "lite"}
              pricingPlansUrl={pricingPlansUrl}
            />
            <PlanCard
              planKey="pro"
              name="Pro"
              priceSummary={t("plan.pro.price")}
              priceDetail={t("plan.pro.detail")}
              trial={t("plan.pro.trial")}
              summary={t("plan.pro.summary")}
              isCurrent={plan === "pro"}
              pricingPlansUrl={pricingPlansUrl}
            />
          </div>
        </div>

        {/* 全てのプランで利用可能な機能 */}
        <div style={{ marginBottom: "24px" }}>
          <div style={{ marginBottom: "12px", fontSize: "18px", fontWeight: 700, color: "#202223" }}>
            {t("plan.features.all")}
          </div>
          <div
            style={{
              marginTop: "12px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: "12px",
            }}
          >
            <FeatureCard
              title={t("plan.feature.stock.title")}
              description={t("plan.feature.stock.description")}
            />
            <FeatureCard
              title={t("plan.feature.sort.title")}
              description={t("plan.feature.sort.description")}
            />
            <FeatureCard
              title={t("plan.feature.visibility.title")}
              description={t("plan.feature.visibility.description")}
            />
          </div>
        </div>

        {/* Pro で利用可能な機能 */}
        <div style={{ marginBottom: "24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
            <span style={{ fontSize: "18px", fontWeight: 700, color: "#202223" }}>
              {t("plan.features.pro")}
            </span>
            <span
              style={{
                fontSize: "12px",
                padding: "2px 8px",
                background: "#2c6ecb",
                color: "#fff",
                borderRadius: "4px",
              }}
            >
              Pro
            </span>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: "12px",
            }}
          >
            <FeatureCard
              title={t("plan.feature.region.title")}
              description={t("plan.feature.region.description")}
              pro
            />
            <FeatureCard
              title={t("plan.feature.nearby.title")}
              description={t("plan.feature.nearby.description")}
              pro
            />
            <FeatureCard
              title={t("plan.feature.orderPick.title")}
              description={t("plan.feature.orderPick.description")}
              pro
            />
            <FeatureCard
              title={t("plan.feature.analytics.title")}
              description={t("plan.feature.analytics.description")}
              pro
            />
          </div>
          {plan !== "pro" && (
            <div style={{ marginTop: "16px" }}>
              <a
                href={pricingPlansUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: "14px", color: "#2c6ecb" }}
              >
                {t("plan.upgrade")}
              </a>
            </div>
          )}
        </div>
      </div>
    </s-page>
  );
}

function PlanCard({
  planKey,
  name,
  priceSummary,
  priceDetail,
  trial,
  summary,
  isCurrent,
  pricingPlansUrl,
}) {
  const { t } = useI18n();
  return (
    <div
      style={{
        padding: "20px",
        background: "#fff",
        borderRadius: "8px",
        boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
        border: isCurrent ? "2px solid #2c6ecb" : "1px solid #e1e3e5",
      }}
    >
      <div style={{ marginBottom: "12px", fontSize: "20px", fontWeight: 700 }}>{name}</div>
      <div style={{ marginBottom: "6px", fontSize: "18px", fontWeight: 700, color: "#202223" }}>
        {priceSummary}
      </div>
      <div style={{ marginBottom: "6px", fontSize: "12px", color: "#6d7175", lineHeight: 1.4 }}>
        {priceDetail}
      </div>
      <div style={{ marginBottom: "12px", fontSize: "13px", color: "#6d7175" }}>{trial}</div>
      <div style={{ marginBottom: "16px", fontSize: "14px", color: "#6d7175", lineHeight: 1.4 }}>
        {summary}
      </div>
      {isCurrent ? (
        <div
          style={{
            display: "inline-block",
            padding: "8px 16px",
            background: "#e1e3e5",
            color: "#414f3b",
            borderRadius: "6px",
            fontSize: "14px",
            fontWeight: 500,
          }}
        >
          {t("plan.card.current")}
        </div>
      ) : (
        <Form method="post" style={{ display: "inline-block" }}>
          <input type="hidden" name="plan" value={planKey} />
          <button
            type="submit"
            style={{
              padding: "8px 16px",
              background: "#2c6ecb",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              fontSize: "14px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            {t("plan.card.choose")}
          </button>
        </Form>
      )}
    </div>
  );
}

function FeatureCard({ title, description, pro }) {
  return (
    <div
      style={{
        padding: "16px",
        background: "#fff",
        borderRadius: "8px",
        boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
        border: "1px solid #e1e3e5",
      }}
    >
      <div style={{ marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
        <span style={{ fontSize: "15px", fontWeight: 700, color: "#202223" }}>{title}</span>
        {pro && (
          <span
            style={{
              fontSize: "10px",
              padding: "2px 6px",
              background: "#2c6ecb",
              color: "#fff",
              borderRadius: "4px",
            }}
          >
            Pro
          </span>
        )}
      </div>
      <div style={{ fontSize: "13px", color: "#6d7175", lineHeight: 1.4 }}>{description}</div>
    </div>
  );
}
