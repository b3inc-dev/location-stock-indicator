// 英語の切り替えの仕組み（app/i18n）の試験。日本語の表示が 1 文字も変わらないことをここで止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createT, resolveLocale, DICTIONARIES } from "../../app/i18n/index.js";

// 辞書に移した日本語の文は、移す前と同じでなければならない（移すたびにここへ足す）
const JA_FIXED = {
  "nav.locations": "ロケーション設定",
  "nav.settings": "在庫表示設定",
  "nav.analytics": "分析",
  "nav.plan": "料金プラン",
};

test("日本語の表示は移す前と 1 文字も変わらない", () => {
  const t = createT("ja");
  for (const [key, text] of Object.entries(JA_FIXED)) assert.equal(t(key), text, key);
  assert.deepEqual(Object.keys(DICTIONARIES.ja).sort(), Object.keys(JA_FIXED).sort(), "ja.js と JA_FIXED のキーをそろえる");
});

test("管理画面の言語の決め方: ja で始まれば日本語、それ以外は英語", () => {
  assert.equal(resolveLocale("ja"), "ja");
  assert.equal(resolveLocale("ja-JP"), "ja");
  assert.equal(resolveLocale(" JA "), "ja");
  assert.equal(resolveLocale("en"), "en");
  assert.equal(resolveLocale("fr"), "en");
  assert.equal(resolveLocale(null), "en");
});

test("英訳が無いキーは日本語を出す（半分だけ英語にならない）・差し込みが効く", () => {
  const dicts = { ja: { a: "こんにちは {name} さん", b: "日本語" }, en: { a: "Hello {name}" } };
  const t = createT("en", dicts);
  assert.equal(t("a", { name: "T" }), "Hello T");
  assert.equal(t("b"), "日本語");
  assert.equal(t("missing"), "missing");
  assert.equal(createT("ja", dicts)("a", {}), "こんにちは {name} さん");
});

test("en.js のキーはすべて ja.js にある", () => {
  for (const key of Object.keys(DICTIONARIES.en)) assert.ok(key in DICTIONARIES.ja, key);
});

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test("画面で使っている t(\"…\") のキーはすべて ja.js にある", () => {
  const files = walk("app").filter((f) => /\.(jsx|tsx|js)$/.test(f) && !f.includes(".test."));
  const used = new Set();
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/\bt\("([\w.]+)"/g)) used.add(m[1]);
  }
  assert.ok(used.size >= 4);
  for (const key of used) assert.ok(key in DICTIONARIES.ja, `${key} が ja.js に無い`);
});
