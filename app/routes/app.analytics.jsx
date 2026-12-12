// app/routes/app.analytics.jsx
/* eslint-disable react/prop-types -- この画面の中だけで使う部品なので、props の型の宣言は省く */

import { Suspense, useState, useMemo, useCallback } from "react";
import { Await, useLoaderData, useOutletContext } from "react-router";
import { PickList, PrimaryLink, StatusBanner } from "../components/admin-ui";
import { authenticate } from "../shopify.server";
import { getAnalyticsDailyData } from "../analytics.server";

/**
 * 分析ページ用: shop と locations を1クエリで取得（app.locations と同じ形式で構文エラーを防ぐ）。
 */
const ANALYTICS_LOADER_QUERY = `#graphql
  query AnalyticsLoader {
    shop {
      id
    }
    locations(first: 100) {
      nodes {
        id
        name
      }
    }
  }
`;

function getDefaultLoaderRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 89);
  const y = (d) => d.getFullYear();
  const m = (d) => String(d.getMonth() + 1).padStart(2, "0");
  const day = (d) => String(d.getDate()).padStart(2, "0");
  return {
    startStr: `${y(start)}-${m(start)}-${day(start)}`,
    endStr: `${y(end)}-${m(end)}-${day(end)}`,
  };
}

export async function loader({ request }) {
  const { admin } = await authenticate.admin(request);

  const range = getDefaultLoaderRange();
  let locations = [];
  let shopId = null;

  try {
    const gqlResponse = await admin.graphql(ANALYTICS_LOADER_QUERY);
    const result = await gqlResponse.json();

    if (result?.errors?.length) {
      console.error("[app.analytics] GraphQL errors:", result.errors);
      return { locations: [], dailyData: Promise.reject(new Error("analytics_loader_graphql")) };
    }

    shopId = result?.data?.shop?.id ?? null;
    const nodes = result?.data?.locations?.nodes ?? [];
    locations = nodes.map((loc) => ({ id: loc.id, name: loc.name }));
  } catch (err) {
    console.error("[app.analytics] loader error:", err);
    return { locations: [], dailyData: Promise.reject(new Error("analytics_loader")) };
  }

  // 集計は数秒かかることがあるので待たずに返し、画面を先に出す（UI ルール 9 章）。
  // 読み取る中身（期間・shop）は今までと同じ。
  const dailyData = shopId
    ? getAnalyticsDailyData(admin, shopId, range.startStr, range.endStr).catch((err) => {
        console.error("[app.analytics] daily data error:", err);
        throw err;
      })
    : Promise.resolve([]);

  return {
    locations,
    dailyData,
  };
}

function formatDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return "";
  const [, m, d] = dateStr.split("-").map(Number);
  return `${m}/${d}`;
}

function getDefaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 6);
  return { startStr: formatDateKey(start), endStr: formatDateKey(end) };
}

/** CSV のセルをエスケープ（ダブルクォートは二重に） */
function csvEscape(str) {
  const s = String(str ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

/** 開始日から終了日までの日付（YYYY-MM-DD）を 1 日ずつ並べる。データの無い日も 0 としてグラフに出すため */
function listDates(startStr, endStr) {
  const dates = [];
  if (!startStr || !endStr || startStr > endStr) return dates;
  const [sy, sm, sd] = startStr.split("-").map(Number);
  const cur = new Date(sy, sm - 1, sd);
  for (let i = 0; i < 400; i += 1) {
    const key = formatDateKey(cur);
    if (key > endStr) break;
    dates.push(key);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

const numberFormat = new Intl.NumberFormat("ja-JP");
const fmt = (n) => numberFormat.format(n ?? 0);

/** グラフの色（9章: 青と橙の2色。赤・緑は使わない） */
const CHART_BLUE = "#2a78d6";
const CHART_ORANGE = "#eb6834";

/**
 * 推移の線グラフ（9章: 軸は1本、値はホバーの吹き出しで読む）。
 * points は [{ date, value }]。線は SVG を枠の幅に伸ばして描き、字と点は HTML で重ねる（狭い画面でも字が小さくならない）。
 */
function TrendChart({ label, points, color = CHART_BLUE }) {
  const [hover, setHover] = useState(null);
  const height = 160;
  const max = Math.max(1, ...points.map((p) => p.value));
  const n = points.length;
  // 横は 0〜100、縦は 0〜100 の座標で描く（preserveAspectRatio="none" で枠いっぱいに伸ばす）
  const px = (i) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const py = (v) => 100 - (v / max) * 100;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${px(i).toFixed(2)},${py(p.value).toFixed(2)}`).join(" ");
  const area = n ? `${line} L${px(n - 1).toFixed(2)},100 L${px(0).toFixed(2)},100 Z` : "";
  const labelIdx = n <= 2 ? points.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const active = hover != null ? points[hover] : null;
  const band = n > 1 ? 100 / (n - 1) : 100;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: "0 8px", margin: "8px 0 12px" }}>
      <div className="Admin-note" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
        <span>{fmt(max)}</span>
        <span>0</span>
      </div>
      <div className="Report-chart" style={{ height }} onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height={height} role="img" aria-label={`${label}の日ごとの推移`} style={{ display: "block", overflow: "visible" }}>
          <line x1="0" x2="100" y1="0" y2="0" stroke="#f1f1f1" vectorEffect="non-scaling-stroke" />
          <line x1="0" x2="100" y1="100" y2="100" stroke="#e3e3e3" vectorEffect="non-scaling-stroke" />
          {area ? <path d={area} fill={color} opacity="0.08" /> : null}
          {line ? <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : null}
          {points.map((p, i) => (
            <rect
              key={p.date}
              x={Math.max(0, px(i) - band / 2)}
              y="0"
              width={band}
              height="100"
              fill="transparent"
              tabIndex={0}
              aria-label={`${formatDisplayDate(p.date)} ${label} ${fmt(p.value)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            />
          ))}
        </svg>
        {active ? (
          <>
            <span
              aria-hidden="true"
              style={{ position: "absolute", left: `${px(hover)}%`, top: `${py(active.value)}%`, width: 8, height: 8, margin: "-6px 0 0 -6px", borderRadius: "50%", background: "#fff", border: `2px solid ${color}`, pointerEvents: "none" }}
            />
            <div className="Report-tooltip" style={{ left: `${px(hover)}%`, top: 0, transform: hover > n / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}>
              <div className="Report-tooltip-head">{formatDisplayDate(active.date)}</div>
              <div><span className="Report-key" style={{ background: color }} />{label} {fmt(active.value)}</div>
            </div>
          </>
        ) : null}
      </div>
      <div />
      <div className="Admin-note" style={{ position: "relative", height: 18, marginTop: 4 }}>
        {labelIdx.map((i) => (
          <span
            key={i}
            style={{ position: "absolute", left: `${px(i)}%`, transform: i === 0 ? "none" : i === n - 1 ? "translateX(-100%)" : "translateX(-50%)", whiteSpace: "nowrap" }}
          >
            {formatDisplayDate(points[i]?.date)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** ロケーションごとの内訳（9章: 細い横棒と割合）。多い順に並べ、0 のロケーションも出す */
function Breakdown({ label, items, total, color = CHART_BLUE }) {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  return (
    <table className="Report-break" aria-label={`${label}のロケーションごとの内訳`}>
      <tbody>
        {sorted.map((item) => {
          const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
          return (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td className="Report-break-bar">
                <span className="Report-share"><span style={{ width: `${pct}%`, background: color }} /></span>
              </td>
              <td className="Report-break-num">{fmt(item.value)}</td>
              <td className="Report-break-pct">{pct}%</td>
            </tr>
          );
        })}
        <tr className="is-total">
          <td>合計</td>
          <td />
          <td className="Report-break-num">{fmt(total)}</td>
          <td className="Report-break-pct">{total > 0 ? "100%" : "—"}</td>
        </tr>
      </tbody>
    </table>
  );
}

export default function AppAnalytics() {
  const { locations, dailyData } = useLoaderData();
  const outletContext = useOutletContext();
  const shopPlan = outletContext?.shopPlan ?? null;
  const isPro = shopPlan?.distribution === "inhouse" || shopPlan?.plan === "pro";

  if (!isPro && shopPlan?.distribution === "public") {
    return (
      <s-page heading="分析">
        <div className="Admin-body">
          <div className="Admin-card" style={{ maxWidth: "560px" }}>
            <div className="Admin-title">分析は Pro プランで使えます</div>
            <p className="Admin-note" style={{ margin: "0 0 16px" }}>
              エリアの表示や、近隣店舗・店舗受け取りボタンのクリックの数を見られます。Pro プランにすると使えます。
            </p>
            {/* 文字だけのリンクにせず、共通のボタンにする（UI ルール v1.1 4章） */}
            <PrimaryLink to="/app/plan">料金プランを見る</PrimaryLink>
          </div>
        </div>
      </s-page>
    );
  }

  // hooks を使う部分は別の部品に分ける（早い return のあとで hooks を呼ばない）
  return <AnalyticsReport locations={locations} dailyData={dailyData} />;
}

function AnalyticsReport({ locations, dailyData }) {
  const [startDate, setStartDate] = useState(() => getDefaultDateRange().startStr);
  const [endDate, setEndDate] = useState(() => getDefaultDateRange().endStr);
  // 空 = 全て選択。ロケーションIDの Set で「選択中」を表す（空なら全ロケーション表示）
  const [selectedLocationIds, setSelectedLocationIds] = useState(() => new Set());

  return (
    <s-page heading="分析">
      <div className="Admin-body">
        {/* 絞り込み。見た目は AdminBlock wide と同じカード（PickList の行が Admin-form の label の余白で高くならないよう、Admin-form の外に置く） */}
        <section className="Admin-card" style={{ marginBottom: 12 }}>
          <div className="Admin-card-head">
            <div className="Admin-title">絞り込み</div>
            <div className="Admin-note">期間とロケーションで絞り込みます。クリックの数は、選んだロケーションの合計です。</div>
          </div>
          <div className="Admin-field-label" style={{ marginBottom: 8 }}>期間</div>
          {/* 期間の欄は同じ幅にする（9章）。日付欄は共通の CSS で枠からはみ出さない（13章） */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", alignItems: "center", gap: 8, marginBottom: 16, maxWidth: 420 }}>
            <input type="date" className="Admin-input" aria-label="開始日" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            <span className="Admin-note">〜</span>
            <input type="date" className="Admin-input" aria-label="終了日" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div className="Admin-field-label" style={{ marginBottom: 8 }}>ロケーション（いくつでも選べます）</div>
          {/* 検索付きの選択リスト（6章）。空＝すべて、は今までと同じ */}
          <PickList
            label="ロケーション"
            allLabel="すべて"
            items={locations.map((loc) => ({ id: loc.id, name: loc.name }))}
            value={[...selectedLocationIds]}
            onChange={(ids) => setSelectedLocationIds(new Set(ids))}
          />
        </section>

        {/* 集計はあとから届く。待つ間は 1 文、失敗は赤いお知らせ（9章） */}
        <Suspense fallback={<p className="Admin-note" role="status">集計しています。</p>}>
          <Await
            resolve={dailyData}
            errorElement={
              <StatusBanner tone="critical" heading="集計できませんでした">
                時間をおいて、画面を開き直してください。
              </StatusBanner>
            }
          >
            {(rows) => (
              <ReportBody
                rows={rows ?? []}
                locations={locations}
                startDate={startDate}
                endDate={endDate}
                selectedLocationIds={selectedLocationIds}
              />
            )}
          </Await>
        </Suspense>
      </div>
    </s-page>
  );
}

function ReportBody({ rows: initialDailyData, locations, startDate, endDate, selectedLocationIds }) {
  const dailyData = useMemo(() => {
    return initialDailyData
      .filter((row) => row.date >= startDate && row.date <= endDate)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [initialDailyData, startDate, endDate]);

  // 表示するロケーション（「全て」選択時は全件、それ以外は選択した ID のみ）
  const filteredLocations = useMemo(() => {
    if (selectedLocationIds.size === 0) return locations;
    return locations.filter((loc) => selectedLocationIds.has(loc.id));
  }, [locations, selectedLocationIds]);

  const totals = useMemo(() => {
    const t = {
      areaDisplayCount: 0,
      nearbyDisplayByLocation: {},
      orderPickByLocation: {},
    };
    for (const row of dailyData) {
      t.areaDisplayCount += row.areaDisplayCount ?? 0;
      for (const [locId, count] of Object.entries(row.nearbyDisplayByLocation ?? {})) {
        t.nearbyDisplayByLocation[locId] = (t.nearbyDisplayByLocation[locId] ?? 0) + count;
      }
      for (const [locId, count] of Object.entries(row.orderPickByLocation ?? {})) {
        t.orderPickByLocation[locId] = (t.orderPickByLocation[locId] ?? 0) + count;
      }
    }
    return t;
  }, [dailyData]);

  // 選択ロケーションのみの合計：近隣店舗クリック数・店舗受け取りボタンクリック数（合計行用）
  const nearbyClickTotal = useMemo(() => {
    return filteredLocations.reduce((sum, loc) => sum + (totals.nearbyDisplayByLocation[loc.id] ?? 0), 0);
  }, [filteredLocations, totals.nearbyDisplayByLocation]);
  const orderPickClickTotal = useMemo(() => {
    return filteredLocations.reduce((sum, loc) => sum + (totals.orderPickByLocation[loc.id] ?? 0), 0);
  }, [filteredLocations, totals.orderPickByLocation]);

  // グラフ用: 期間の全日（データの無い日は 0）
  const series = useMemo(() => {
    const byDate = new Map(dailyData.map((row) => [row.date, row]));
    return listDates(startDate, endDate).map((date) => {
      const row = byDate.get(date);
      return {
        date,
        area: row?.areaDisplayCount ?? 0,
        nearby: filteredLocations.reduce((s, loc) => s + (row?.nearbyDisplayByLocation?.[loc.id] ?? 0), 0),
        orderPick: filteredLocations.reduce((s, loc) => s + (row?.orderPickByLocation?.[loc.id] ?? 0), 0),
      };
    });
  }, [dailyData, filteredLocations, startDate, endDate]);
  const dayCount = series.length;

  const handleDownloadCSV = useCallback(() => {
    const headers = [
      "日付",
      "エリア表示回数",
      "近隣店舗クリック数",
      ...filteredLocations.map((loc) => `${loc.name} 表示`),
      "店舗受け取りボタンクリック数",
      ...filteredLocations.map((loc) => `${loc.name} クリック`),
    ];
    const rows = [];

    const toNearbyTotal = (row) =>
      filteredLocations.reduce((s, loc) => s + (row.nearbyDisplayByLocation?.[loc.id] ?? 0), 0);
    const toOrderPickTotal = (row) =>
      filteredLocations.reduce((s, loc) => s + (row.orderPickByLocation?.[loc.id] ?? 0), 0);

    rows.push([
      "合計",
      totals.areaDisplayCount,
      nearbyClickTotal,
      ...filteredLocations.map((loc) => totals.nearbyDisplayByLocation[loc.id] ?? 0),
      orderPickClickTotal,
      ...filteredLocations.map((loc) => totals.orderPickByLocation[loc.id] ?? 0),
    ]);
    dailyData.forEach((row) => {
      rows.push([
        formatDisplayDate(row.date),
        row.areaDisplayCount ?? 0,
        toNearbyTotal(row),
        ...filteredLocations.map((loc) => row.nearbyDisplayByLocation?.[loc.id] ?? 0),
        toOrderPickTotal(row),
        ...filteredLocations.map((loc) => row.orderPickByLocation?.[loc.id] ?? 0),
      ]);
    });

    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => csvEscape(cell)).join(","))
      .join("\n");
    const blob = new Blob(["﻿" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `分析_${startDate}_${endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [
    filteredLocations,
    totals,
    dailyData,
    nearbyClickTotal,
    orderPickClickTotal,
    startDate,
    endDate,
  ]);

  const perDay = (n) => (dayCount > 0 ? (n / dayCount).toFixed(1) : "0");
  const nearbyItems = filteredLocations.map((loc) => ({ id: loc.id, name: loc.name, value: totals.nearbyDisplayByLocation[loc.id] ?? 0 }));
  const orderPickItems = filteredLocations.map((loc) => ({ id: loc.id, name: loc.name, value: totals.orderPickByLocation[loc.id] ?? 0 }));

  return (
    <>
      {/* 数字のタイル（9章: 4つまで）と 1 行の補足 */}
      <div className="Report-kpis" role="group" aria-label="期間の合計">
        <div className="Report-kpi">
          <div className="Report-kpi-label">エリアの表示</div>
          <div className="Report-kpi-value">{fmt(totals.areaDisplayCount)}<small>回</small></div>
          <div className="Report-kpi-sub">1 日あたり {perDay(totals.areaDisplayCount)} 回</div>
        </div>
        <div className="Report-kpi">
          <div className="Report-kpi-label">近隣店舗のクリック</div>
          <div className="Report-kpi-value">{fmt(nearbyClickTotal)}<small>回</small></div>
          <div className="Report-kpi-sub">1 日あたり {perDay(nearbyClickTotal)} 回</div>
        </div>
        <div className="Report-kpi">
          <div className="Report-kpi-label">店舗受け取りボタンのクリック</div>
          <div className="Report-kpi-value">{fmt(orderPickClickTotal)}<small>回</small></div>
          <div className="Report-kpi-sub">1 日あたり {perDay(orderPickClickTotal)} 回</div>
        </div>
      </div>
      <div className="Report-card-head" style={{ alignItems: "center" }}>
        <p className="Report-meta" style={{ margin: 0 }}>
          {formatDisplayDate(startDate)}〜{formatDisplayDate(endDate)}（{dayCount} 日）・{filteredLocations.length} か所のロケーション。日ごとの数は CSV に入っています。
        </p>
        <div className="Report-card-head-end">
          {/* 書き出しは白いボタン（4章） */}
          <button type="button" className="Admin-secondary" onClick={handleDownloadCSV}>
            <s-icon type="export" />
            CSV を書き出す
          </button>
        </div>
      </div>

      {/* 指標 1 つにつきグラフ 1 枚（9章） */}
      <section className="Admin-card Report-card">
        <div className="Report-card-head">
          <div>
            <div className="Admin-title">エリアの表示</div>
            <div className="Admin-note">商品ページでエリアごとの在庫が出た回数です。</div>
          </div>
        </div>
        <TrendChart label="エリアの表示" points={series.map((p) => ({ date: p.date, value: p.area }))} />
      </section>

      <section className="Admin-card Report-card">
        <div className="Report-card-head">
          <div>
            <div className="Admin-title">近隣店舗のクリック</div>
            <div className="Admin-note">「近隣店舗」を開いた回数です。下はロケーションごとの内訳です。</div>
          </div>
        </div>
        <TrendChart label="近隣店舗のクリック" points={series.map((p) => ({ date: p.date, value: p.nearby }))} />
        <Breakdown label="近隣店舗のクリック" items={nearbyItems} total={nearbyClickTotal} />
      </section>

      <section className="Admin-card Report-card">
        <div className="Report-card-head">
          <div>
            <div className="Admin-title">店舗受け取りボタンのクリック</div>
            <div className="Admin-note">「この店舗で受け取る」を押した回数です。下はロケーションごとの内訳です。</div>
          </div>
        </div>
        <TrendChart label="店舗受け取りボタンのクリック" color={CHART_ORANGE} points={series.map((p) => ({ date: p.date, value: p.orderPick }))} />
        <Breakdown label="店舗受け取りボタンのクリック" color={CHART_ORANGE} items={orderPickItems} total={orderPickClickTotal} />
      </section>
    </>
  );
}
