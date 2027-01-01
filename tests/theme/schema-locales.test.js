// テーマのブロックの設定名（schema）を locales の t: キーにした試験。
// 日本語の管理画面のテーマエディタに出る設定名が、移す前と 1 文字も変わらないことを止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const BLOCK = "extensions/location-stock-theme/blocks/location-stock-indicator.liquid";
const LOCALES = "extensions/location-stock-theme/locales/";
// 移す前の設定名（2026-12-27 の main のブロックから取り出した 91 個と、12/28 に足したブロック名・H2 の 2 個）
const FIXED = JSON.parse(readFileSync("tests/theme/schema-ja.fixed.json", "utf8"));

function schema() {
  const s = readFileSync(BLOCK, "utf8");
  return JSON.parse(s.slice(s.indexOf("{% schema %}") + "{% schema %}".length, s.indexOf("{% endschema %}")));
}
const locale = (name) => JSON.parse(readFileSync(LOCALES + name, "utf8"));
const lookup = (dict, key) => key.split(".").reduce((o, p) => (o == null ? undefined : o[p]), dict);
function tKeys(value, out = []) {
  if (typeof value === "string" && value.startsWith("t:")) out.push(value.slice(2));
  else if (value && typeof value === "object") for (const v of Object.values(value)) tKeys(v, out);
  return out;
}

test("ブロックの t: キーはすべて日本語の locales にあり、移す前の文と同じ", () => {
  const ja = locale("ja.schema.json");
  const keys = tKeys(schema());
  assert.equal(keys.length, Object.keys(FIXED).length);
  for (const key of keys) assert.equal(lookup(ja, key), FIXED[key], key);
});

test("英語（既定）の locales にもすべてのキーがある（無いとテーマエディタにキーがそのまま出る）", () => {
  const en = locale("en.default.schema.json");
  for (const key of tKeys(schema())) assert.equal(typeof lookup(en, key), "string", key);
});

test("schema に日本語の設定名がじかに残っていない（既定の文 default はお客様の文なので別の PR）", () => {
  const left = [];
  JSON.stringify(schema(), (k, v) => {
    if (typeof v === "string" && k !== "default" && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v)) left.push(`${k}: ${v}`);
    return v;
  });
  assert.deepEqual(left, []);
});

test("テーマエディタに出る名前・設定名（name・label・info・content）は、英語も日本語もじかに書かず t: キー", () => {
  const left = [];
  JSON.stringify(schema(), (k, v) => {
    if (typeof v === "string" && ["name", "label", "info", "content", "placeholder"].includes(k) && !v.startsWith("t:")) left.push(`${k}: ${v}`);
    return v;
  });
  assert.deepEqual(left, []);
});

test("ブロック名は Shopify の上限 25 文字以下（ja・en とも）", () => {
  // 2 つ目のブロックを足すときは、キーを blocks.<名前>.name にする
  for (const f of ["ja.schema.json", "en.default.schema.json"]) {
    const name = lookup(locale(f), schema().name.slice(2));
    assert.ok([...name].length <= 25, `${f}: ${name}`);
  }
});
