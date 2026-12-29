import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_LOCATION_IDS,
  MAX_LOCATION_ROWS_PER_DAY,
  getDailyFromDb,
  incrementsFor,
  isNearToday,
  recordAnalyticsEventDb as recordAt,
} from "./analyticsStore.server.js";

// 試験の「今」は 2026-12-26 の昼（UTC）に固定する
const NOW = Date.parse("2026-12-26T12:00:00Z");
const recordAnalyticsEventDb = (db, shop, date, type, payload) => recordAt(db, shop, date, type, payload, { now: NOW });

// INSERT ... ON CONFLICT DO UPDATE count + 1 をまねる小さな DB
function fakeDb() {
  const rows = new Map();
  let transactions = 0;
  return {
    rows,
    transactions: () => transactions,
    $executeRaw(strings, ...values) {
      assert.match(strings.join("?"), /ON CONFLICT .* DO UPDATE SET "count" = "AnalyticsDaily"\."count" \+ 1/s);
      const capped = strings.join("?").includes("COUNT(*)");
      return async () => {
        const [shop, date, metric, locationId] = values;
        const key = JSON.stringify([shop, date, metric, locationId]);
        if (capped && !rows.has(key)) {
          // 上限つきの SQL の差し込み: shop, date, metric, locationId, shop, date, metric, 上限, …
          const CAP_INDEX = 7;
          const cap = values[CAP_INDEX];
          const same = [...rows.values()].filter((r) => r.shop === shop && r.date === date && r.metric === metric);
          if (same.length >= cap) return 0;
        }
        const row = rows.get(key) ?? { shop, date, metric, locationId, count: 0 };
        row.count += 1;
        rows.set(key, row);
        return 1;
      };
    },
    async $transaction(ops) {
      transactions++;
      for (const op of ops) await op();
    },
    analyticsDaily: {
      async findMany({ where }) {
        return [...rows.values()].filter(
          (r) => r.shop === where.shop && r.date >= where.date.gte && r.date <= where.date.lte
        );
      },
    },
  };
}

test("each event type adds the same counts as the metafield form", () => {
  assert.deepEqual(incrementsFor("area_display"), [{ metric: "area_display", locationId: "" }]);
  assert.deepEqual(incrementsFor("nearby_click", { locationIds: ["1", "2", "1", ""] }), [
    { metric: "nearby_click", locationId: "" },
    { metric: "nearby_display", locationId: "1" },
    { metric: "nearby_display", locationId: "2" },
  ]);
  assert.deepEqual(incrementsFor("order_pick_click", { locationId: "9" }), [
    { metric: "order_pick_click", locationId: "" },
    { metric: "order_pick", locationId: "9" },
  ]);
  assert.deepEqual(incrementsFor("order_pick_click"), [{ metric: "order_pick_click", locationId: "" }]);
  assert.deepEqual(incrementsFor("unknown"), []);
});

test("twenty events at the same moment are all counted", async () => {
  const db = fakeDb();
  await Promise.all(
    Array.from({ length: 20 }, () => recordAnalyticsEventDb(db, "a.myshopify.com", "2026-12-26", "area_display"))
  );
  const days = await getDailyFromDb(db, "a.myshopify.com", "2026-12-01", "2026-12-31");
  assert.equal(days["2026-12-26"].areaDisplayCount, 20);
});

test("daily read builds the same shape as the analytics screen expects", async () => {
  const db = fakeDb();
  const shop = "a.myshopify.com";
  await recordAnalyticsEventDb(db, shop, "2026-12-26", "nearby_click", { locationIds: ["1", "2"] });
  await recordAnalyticsEventDb(db, shop, "2026-12-26", "nearby_click", { locationIds: ["1"] });
  await recordAnalyticsEventDb(db, shop, "2026-12-26", "order_pick_click", { locationId: "2" });
  await recordAnalyticsEventDb(db, "other.myshopify.com", "2026-12-26", "area_display");
  await recordAnalyticsEventDb(db, shop, "2026-12-27", "area_display");
  const days = await getDailyFromDb(db, shop, "2026-12-01", "2026-12-26");
  assert.deepEqual(days, {
    "2026-12-26": {
      areaDisplayCount: 0,
      nearbyClickCount: 2,
      nearbyDisplayByLocation: { 1: 2, 2: 1 },
      orderPickClickCount: 1,
      orderPickByLocation: { 2: 1 },
    },
  });
});

test("one event is one transaction; bad input writes nothing", async () => {
  const db = fakeDb();
  await recordAnalyticsEventDb(db, "a.myshopify.com", "2026-12-26", "nearby_click", { locationIds: ["1", "2"] });
  assert.equal(db.transactions(), 1);
  await recordAnalyticsEventDb(db, "", "2026-12-26", "area_display");
  await recordAnalyticsEventDb(db, "a.myshopify.com", "26-12-2026", "area_display");
  await recordAnalyticsEventDb(db, "a.myshopify.com", "2026-12-26", "unknown");
  assert.equal(db.transactions(), 1);
});

test("location ids from the storefront are limited in shape and number", () => {
  const ok = ["1", "gid://shopify/Location/22"];
  const bad = ["abc", "1; DROP", "gid://shopify/Product/3", "1".repeat(21), "<x>", ""];
  assert.deepEqual(
    incrementsFor("nearby_click", { locationIds: [...ok, ...bad] }).slice(1).map((r) => r.locationId),
    ok
  );
  const many = Array.from({ length: 100 }, (_, i) => String(i + 1));
  assert.equal(incrementsFor("nearby_click", { locationIds: many }).length, 1 + MAX_LOCATION_IDS);
  assert.deepEqual(incrementsFor("order_pick_click", { locationId: "x" }), [{ metric: "order_pick_click", locationId: "" }]);
});

test("dates far from today are not counted (only today ±1 day, UTC)", async () => {
  assert.equal(isNearToday("2026-12-25", NOW), true);
  assert.equal(isNearToday("2026-12-26", NOW), true);
  assert.equal(isNearToday("2026-12-27", NOW), true);
  assert.equal(isNearToday("2026-12-24", NOW), false);
  assert.equal(isNearToday("2027-01-02", NOW), false);
  assert.equal(isNearToday("2026-02-30", NOW), false);
  const db = fakeDb();
  await recordAnalyticsEventDb(db, "a.myshopify.com", "2020-01-01", "area_display");
  await recordAnalyticsEventDb(db, "a.myshopify.com", "2026-12-28", "area_display");
  assert.equal(db.rows.size, 0);
});

test("per-location rows stop growing at the daily cap, but existing ones still count", async () => {
  const db = fakeDb();
  const shop = "a.myshopify.com";
  for (let i = 0; i < MAX_LOCATION_ROWS_PER_DAY + 40; i += 20) {
    const ids = Array.from({ length: 20 }, (_, k) => String(i + k + 1));
    await recordAnalyticsEventDb(db, shop, "2026-12-26", "nearby_click", { locationIds: ids });
  }
  const perLocation = [...db.rows.values()].filter((r) => r.metric === "nearby_display");
  assert.equal(perLocation.length, MAX_LOCATION_ROWS_PER_DAY);
  await recordAnalyticsEventDb(db, shop, "2026-12-26", "nearby_click", { locationIds: ["1"] });
  const days = await getDailyFromDb(db, shop, "2026-12-26", "2026-12-26");
  assert.equal(days["2026-12-26"].nearbyDisplayByLocation["1"], 2);
  assert.equal(days["2026-12-26"].nearbyClickCount, Math.ceil((MAX_LOCATION_ROWS_PER_DAY + 40) / 20) + 1);
});
