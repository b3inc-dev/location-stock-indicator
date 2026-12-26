import assert from "node:assert/strict";
import test from "node:test";
import { conflictBackoffMs, getAnalyticsDailyData, recordAnalyticsEvent } from "./analytics.server.js";

const date = "2026-01-15";
function internalError() {
  class GraphqlQueryError extends Error {}
  return new GraphqlQueryError("Internal error. Fixture");
}

function fixture({ beforeWrite, initial } = {}) {
  let field = initial ?? null;
  let writes = 0;
  const client = {
    async graphql(query, { variables }) {
      if (!query.includes("mutation")) {
        const snapshot = structuredClone(field);
        return { json: async () => ({ data: { shop: { metafield: snapshot } } }) };
      }
      const update = variables.metafields[0];
      const commit = () => { field = { value: update.value, compareDigest: "digest-" + writes }; };
      writes++;
      if (beforeWrite) await beforeWrite(writes, commit);
      const result = update.compareDigest !== (field?.compareDigest ?? null)
        ? { userErrors: [{ code: "STALE_OBJECT" }] }
        : (commit(), { metafields: [{ id: "fixture" }], userErrors: [] });
      return { json: async () => ({ data: { metafieldsSet: result } }) };
    },
  };
  return {
    record: (type = "area_display") => recordAnalyticsEvent(client, "fixture", date, type),
    day: () => JSON.parse(field.value)[date],
    writes: () => writes,
  };
}

for (const committed of [false, true]) {
  test("internal error with committed=" + committed, async () => {
    const f = fixture({ beforeWrite(n, commit) {
      if (n === 1) { if (committed) commit(); throw internalError(); }
    } });
    await f.record();
    assert.equal(f.day().areaDisplayCount, 1);
    assert.equal(f.writes(), committed ? 1 : 2);
  });
}

test("two events on one month both survive a digest conflict", async () => {
  const f = fixture();
  await Promise.all([f.record(), f.record("nearby_click")]);
  assert.equal(f.day().areaDisplayCount, 1);
  assert.equal(f.day().nearbyClickCount, 1);
});

test("repeated upstream failure is bounded", async () => {
  const f = fixture({ beforeWrite() { throw internalError(); } });
  await assert.rejects(f.record(), /Internal error/);
  assert.equal(f.writes(), 2);
});

test("invalid existing month never becomes an empty write", async () => {
  const f = fixture({ initial: { value: "{", compareDigest: "existing" } });
  await assert.rejects(f.record());
  assert.equal(f.writes(), 0);
});

test("five events at the same moment on one month all survive (waits before re-reading)", async () => {
  const f = fixture();
  await Promise.all([f.record(), f.record(), f.record(), f.record("nearby_click"), f.record("order_pick_click")]);
  assert.equal(f.day().areaDisplayCount, 3);
  assert.equal(f.day().nearbyClickCount, 1);
  assert.equal(f.day().orderPickClickCount, 1);
});

test("a month that is always stale gives up after a bounded number of writes", async () => {
  const f = fixture({ beforeWrite(n, commit) { commit(); } });
  await assert.rejects(f.record(), /Analytics update conflicted/);
  assert.equal(f.writes(), 5);
});

test("the wait grows with each conflict and stays short", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => conflictBackoffMs(n, () => 0)), [20, 40, 80, 160]);
  assert.deepEqual([0, 1, 2, 3].map((n) => conflictBackoffMs(n, () => 1)), [40, 80, 160, 320]);
});

test("analytics screen adds DB counts to the metafield counts (switch day stays exact)", async () => {
  const month = {
    "2026-12-24": { areaDisplayCount: 3 },
    "2026-12-26": { areaDisplayCount: 1 },
  };
  const admin = {
    async graphql(_query, { variables }) {
      const metafield = variables.key === "analytics_2026_12"
        ? { value: JSON.stringify(month), compareDigest: "d" }
        : null;
      return { json: async () => ({ data: { shop: { metafield } } }) };
    },
  };
  const db = {
    analyticsDaily: {
      async findMany({ where }) {
        assert.equal(where.shop, "a.myshopify.com");
        return [{ date: "2026-12-26", metric: "area_display", locationId: "", count: 7 }];
      },
    },
  };
  const rows = await getAnalyticsDailyData(admin, "gid", "2026-12-01", "2026-12-31", { db, shop: "a.myshopify.com" });
  assert.deepEqual(rows.map((r) => [r.date, r.areaDisplayCount]), [["2026-12-24", 3], ["2026-12-26", 8]]);
  const metafieldOnly = await getAnalyticsDailyData(admin, "gid", "2026-12-01", "2026-12-31");
  assert.deepEqual(metafieldOnly.map((r) => [r.date, r.areaDisplayCount]), [["2026-12-24", 3], ["2026-12-26", 1]]);
});

test("analytics screen still shows metafield counts when the DB cannot be read", async () => {
  const admin = {
    async graphql(_query, { variables }) {
      const metafield = variables.key === "analytics_2026_12"
        ? { value: JSON.stringify({ "2026-12-24": { areaDisplayCount: 3 } }), compareDigest: "d" }
        : null;
      return { json: async () => ({ data: { shop: { metafield } } }) };
    },
  };
  const db = { analyticsDaily: { async findMany() { throw new Error("db down"); } } };
  const quietError = console.error;
  console.error = () => {};
  try {
    const rows = await getAnalyticsDailyData(admin, "gid", "2026-12-01", "2026-12-31", { db, shop: "a.myshopify.com" });
    assert.deepEqual(rows.map((r) => [r.date, r.areaDisplayCount]), [["2026-12-24", 3]]);
  } finally {
    console.error = quietError;
  }
});
