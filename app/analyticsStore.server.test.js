import assert from "node:assert/strict";
import test from "node:test";
import { MAX_LOCATION_IDS, getDailyFromDb, incrementsFor, recordAnalyticsEventDb } from "./analyticsStore.server.js";

// INSERT ... ON CONFLICT DO UPDATE count + 1 をまねる小さな DB
function fakeDb() {
  const rows = new Map();
  let transactions = 0;
  return {
    rows,
    transactions: () => transactions,
    $executeRaw(strings, ...values) {
      assert.match(strings.join("?"), /ON CONFLICT .* DO UPDATE SET "count" = "AnalyticsDaily"\."count" \+ 1/s);
      return async () => {
        const [shop, date, metric, locationId] = values;
        const key = JSON.stringify([shop, date, metric, locationId]);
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
  await recordAnalyticsEventDb(db, shop, "2027-01-02", "area_display");
  const days = await getDailyFromDb(db, shop, "2026-12-01", "2026-12-31");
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
