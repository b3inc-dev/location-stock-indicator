/**
 * 分析の回数を Postgres（AnalyticsDaily）で数える。
 * 1 件ごとに INSERT ... ON CONFLICT DO UPDATE で count + 1 するので、同時に来てもぶつからない。
 * 方針: docs/ANALYTICS_RMW_AND_I18N.md 1.1（案 B）
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 店頭から来る店舗 ID は数字か Location の GID だけ受ける（だれでも送れるので、形と件数を絞る）
const LOCATION_ID_RE = /^(?:gid:\/\/shopify\/Location\/)?\d{1,20}$/;
export const MAX_LOCATION_IDS = 20;
// 1 店・1 日・1 種類あたりの店舗ごとの行の上限。知らない店舗 ID を送り続けられても行が増え続けない
export const MAX_LOCATION_ROWS_PER_DAY = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 日付が今日（UTC）の前後 1 日に入るか。店頭の時計のずれと時差は 1 日あれば足りる */
export function isNearToday(dateStr, now = Date.now()) {
  if (!DATE_RE.test(String(dateStr))) return false;
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(t)) return false;
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  return t >= today - DAY_MS && t <= today + DAY_MS;
}

/** イベント 1 件で足す行の一覧 */
export function incrementsFor(eventType, payload = {}) {
  const rows = [];
  const locationRows = (metric, ids) => {
    const seen = new Set();
    for (const raw of ids) {
      if (seen.size >= MAX_LOCATION_IDS) break;
      const id = String(raw ?? "").trim();
      if (!LOCATION_ID_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      rows.push({ metric, locationId: id });
    }
  };
  if (eventType === "area_display") {
    rows.push({ metric: "area_display", locationId: "" });
  } else if (eventType === "nearby_click") {
    rows.push({ metric: "nearby_click", locationId: "" });
    locationRows("nearby_display", Array.isArray(payload.locationIds) ? payload.locationIds : []);
  } else if (eventType === "order_pick_click") {
    rows.push({ metric: "order_pick_click", locationId: "" });
    locationRows("order_pick", [payload.locationId]);
  }
  return rows;
}

/**
 * 1 件のイベントを数える
 * @param {object} db - Prisma client（$executeRaw / $transaction）
 * @param {string} shop - myshopify ドメイン
 */
export async function recordAnalyticsEventDb(db, shop, dateStr, eventType, payload = {}, { now = Date.now() } = {}) {
  if (!shop || !isNearToday(dateStr, now)) return;
  const rows = incrementsFor(eventType, payload);
  if (rows.length === 0) return;
  // incrementsFor は全体の行（locationId が空）を先に返す。店舗ごとの行が上限で入らなくても、
  // 全体の回数（クリック数など）は必ず数えるため。
  await db.$transaction(
    rows.map(({ metric, locationId }) =>
      locationId === ""
        ? db.$executeRaw`
        INSERT INTO "AnalyticsDaily" ("shop", "date", "metric", "locationId", "count")
        VALUES (${shop}, ${dateStr}, ${metric}, ${locationId}, 1)
        ON CONFLICT ("shop", "date", "metric", "locationId")
        DO UPDATE SET "count" = "AnalyticsDaily"."count" + 1`
        : // 店舗ごとの行は、新しい行を作るときだけ上限を見る。同時の書き込みでは、上限を少し超えることも、
          // 上限ちょうどのときにまれに 1 件数え落ちることもある（数え続けると行が増え続ける心配よりは小さい）。
          db.$executeRaw`
        INSERT INTO "AnalyticsDaily" ("shop", "date", "metric", "locationId", "count")
        SELECT ${shop}, ${dateStr}, ${metric}, ${locationId}, 1
        WHERE (
          SELECT COUNT(*) FROM "AnalyticsDaily"
          WHERE "shop" = ${shop} AND "date" = ${dateStr} AND "metric" = ${metric}
        ) < ${MAX_LOCATION_ROWS_PER_DAY}
        OR EXISTS (
          SELECT 1 FROM "AnalyticsDaily"
          WHERE "shop" = ${shop} AND "date" = ${dateStr} AND "metric" = ${metric} AND "locationId" = ${locationId}
        )
        ON CONFLICT ("shop", "date", "metric", "locationId")
        DO UPDATE SET "count" = "AnalyticsDaily"."count" + 1`
    )
  );
}

function emptyDay() {
  return {
    areaDisplayCount: 0,
    nearbyClickCount: 0,
    nearbyDisplayByLocation: {},
    orderPickClickCount: 0,
    orderPickByLocation: {},
  };
}

/** 期間内の日ごとの回数（metafield と同じ形）。行が無い日は入らない */
export async function getDailyFromDb(db, shop, startDate, endDate) {
  const byDate = {};
  if (!shop) return byDate;
  const rows = await db.analyticsDaily.findMany({
    where: { shop, date: { gte: startDate, lte: endDate } },
  });
  for (const { date, metric, locationId, count } of rows) {
    const day = (byDate[date] ??= emptyDay());
    if (metric === "area_display") day.areaDisplayCount += count;
    else if (metric === "nearby_click") day.nearbyClickCount += count;
    else if (metric === "order_pick_click") day.orderPickClickCount += count;
    else if (metric === "nearby_display" && locationId) {
      day.nearbyDisplayByLocation[locationId] = (day.nearbyDisplayByLocation[locationId] || 0) + count;
    } else if (metric === "order_pick" && locationId) {
      day.orderPickByLocation[locationId] = (day.orderPickByLocation[locationId] || 0) + count;
    }
  }
  return byDate;
}
