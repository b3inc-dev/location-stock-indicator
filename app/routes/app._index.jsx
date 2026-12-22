// app/routes/app._index.jsx

import { useLoaderData, useOutletContext } from "react-router";
import { PrimaryLink, SecondaryLink } from "../components/admin-ui";
import { authenticate } from "../shopify.server";

/**
 * Home 画面用 loader
 * - セッション確認（未ログインなら Shopify 側へリダイレクト）
 * - shop ドメインだけ UI に渡しておく（表示に使いたいとき用）
 */
export async function loader({ request }) {
  const { session } = await authenticate.admin(request);

  return {
    shop: session.shop, // 例: "location-stock-indicator.myshopify.com"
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
  const deliverySettingsUrl = shop ? `https://${shop}/admin/settings/shipping` : null;
  return (
    <section className="Admin-home-card">
      <div className="Admin-title">配送とローカルデリバリーの表示</div>
      <p className="Admin-note" style={{ margin: "0 0 8px" }}>
        ロケーション一覧の「配送できる」「ローカルデリバリーできる」は、Shopify の配送プロファイルの設定から読み取ります。並び順の「配送できるロケーションを先に」なども同じ設定を使います。
      </p>
      <p className="Admin-note" style={{ margin: "0 0 12px" }}>
        設定 → 配送と配達 → 配送プロファイルで、ロケーションを足してゾーンを作ると出ます。ゾーン名に「Local delivery」「ローカル」「東京都」などが入ると、ローカルデリバリーとみなします。
      </p>
      {deliverySettingsUrl && (
        <a href={deliverySettingsUrl} target="_blank" rel="noopener noreferrer" className="Admin-secondary">
          配送の設定を開く
        </a>
      )}
    </section>
  );
}

/**
 * /app の Home 画面（UI ルールの形2: 左に手順、右に要約。スマホでは要約が上）
 */
export default function AppIndex() {
  const { shop } = useLoaderData();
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

  // 契約の状態を Shopify から読めなかったとき（#48）
  const planCheckFailed = !isInhouse && shopPlan?.planCheckFailed === true;
  const planLabel = isInhouse
    ? "Pro"
    : planCheckFailed
      ? "契約の状態を確認できませんでした"
      : plan === "pro"
        ? "Pro"
        : plan === "lite"
          ? "Lite"
          : "まだ選んでいません";

  return (
    <s-page heading="ホーム">
      <div className="Admin-body">
        <div className="Admin-home">
          <div className="Admin-home-main">
            <StepCard
              title="1. ロケーション設定"
              description="商品ページに出すロケーションと、その名前・並び順を決めます。"
              action={
                needsPlan
                  ? <SecondaryLink to="/app/locations">ロケーション設定を開く</SecondaryLink>
                  : <PrimaryLink to="/app/locations">ロケーション設定を開く</PrimaryLink>
              }
            />
            <DeliveryProfileCard shop={shop} />
            <StepCard
              title="2. 在庫表示設定"
              description="在庫マーク（◯△✕）、在庫数の出し方、在庫の状態の言葉などを決めます。"
              action={<SecondaryLink to="/app/settings">在庫表示設定を開く</SecondaryLink>}
            />
          </div>
          <div className="Admin-home-side">
            <section className="Admin-home-card">
              <div className="Admin-kicker">今の料金プラン</div>
              <div className="Admin-figure" style={{ marginBottom: 8 }}>{planLabel}</div>
              {!isInhouse && !plan && (
                <PrimaryLink to="/app/plan">{planCheckFailed ? "料金プランの画面で確かめる" : "料金プランを選ぶ"}</PrimaryLink>
              )}
              {!isInhouse && plan === "lite" && (
                <>
                  <p className="Admin-note" style={{ margin: "0 0 8px" }}>Pro にすると、すべての機能を使えます。</p>
                  <SecondaryLink to="/app/plan">料金プランを見る</SecondaryLink>
                </>
              )}
              {isInhouse && <p className="Admin-note" style={{ margin: 0 }}>すべての機能を使えます。</p>}
              {showBillingNote && (
                <p className="Admin-note" style={{ margin: "8px 0 0" }}>開発ストアはテスト課金なので、請求されません。</p>
              )}
            </section>

            <section className="Admin-home-card">
              <div className="Admin-kicker">ロケーションの数</div>
              <span className="Admin-figure">{locationsCount}</span>
              <span className="Admin-note" style={{ marginLeft: 4 }}>か所</span>
            </section>
          </div>
        </div>
      </div>
    </s-page>
  );
}
