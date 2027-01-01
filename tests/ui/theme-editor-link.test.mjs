// ホームの「テーマエディタで追加する」のリンク（App Store 要件 5.1: 入れ方の案内）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { themeEditorAddBlockUrl } from "../../app/utils/themeEditorLink.js";

test("商品ページのメインのセクションにアプリのブロックを足す URL", () => {
  assert.equal(
    themeEditorAddBlockUrl("shop-a.myshopify.com", "abc123"),
    "https://shop-a.myshopify.com/admin/themes/current/editor?template=product&addAppBlockId=abc123%2Flocation-stock-indicator&target=mainSection",
  );
});

test("店か client_id が無いときはリンクを出さない", () => {
  assert.equal(themeEditorAddBlockUrl("", "abc"), null);
  assert.equal(themeEditorAddBlockUrl("shop-a.myshopify.com", ""), null);
});

test("店のドメインが xxx.myshopify.com の形でないときはリンクを出さない", () => {
  assert.equal(themeEditorAddBlockUrl("evil.example.com", "abc"), null);
  assert.equal(themeEditorAddBlockUrl("shop-a.myshopify.com/x", "abc"), null);
});

test("ブロックのファイル名がリンクの名前と同じ", () => {
  assert.ok(existsSync("extensions/location-stock-theme/blocks/location-stock-indicator.liquid"));
});

test("リンクは管理画面の中で開く（target=_top。新しいタブにしない）", () => {
  const src = readFileSync("app/routes/app._index.jsx", "utf8");
  assert.match(src, /<a href=\{addBlockUrl\} target="_top" className="Admin-secondary">/);
});
