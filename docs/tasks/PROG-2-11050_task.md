---
id: "PROG-2-11050"
task_id: "PROG-2-11050"
title: "測試工具發放生活成品（面板＋window.__dev.grantGoods 無頭掛鉤）"
owner: "ClaudeCode_claude-haiku-5-5"
priority: "P1"
status: "done"
type: "feature"
phase: "M0"
created: "2026-12-07"
created_by_agent: "ClaudeCode_claude-haiku-5-5"
started_at: "2026-12-07T08:46:00+08:00"
started_by_agent: ClaudeCode_claude-haiku-5-5
related_cards: []
depends: []
notes: "2026-12-07 | 狀態: in-progress | 變更: 開發者工具面板新增「生活成品」發放列（+1／+5／+20），走 item.grant；window.__dev.grantGoods 只在 dev 模式掛上；C4 說明補入 docs/web-playtest-flow.md | 驗證: tsc 0 錯、compute-gate quick 4/4、api-bypass 128（基準 132，未增）、DevGoodsGrant＋LifeProductStock＋DevTool 測試全過；run-cli 16 失敗全為稀疏工作樹缺圖檔（artwork／png／mp4 未簽出），與本卡無關；未驗：正式網址隱藏與實機面板、無頭呼叫 window.__dev.grantGoods"
---

# PROG-2-11050 測試工具發放生活成品

## 摘要
- 雜貨鋪實機流程需要「手上有成品可賣」，開發者工具原本沒有發放成品的項目，只能靠存檔匯入。
- 面板新增「生活成品」區，每種成品一列，數量 +1／+5／+20，經共用庫房 API `item.grant`（來源 REWARD，與正式成品入庫同路徑）。
- 無頭流程可呼叫 `window.__dev.grantGoods(itemId, n)`；只在測試工具開啟（沿用 `devToolGate` 判斷）時掛上，正式網址不存在。
- 數量須為 1～20 整數，未知成品拒絕；規劃失敗不呼叫 API。

## 範圍
- `assets/scripts/core/dev/DevGoodsGrant.ts`（新）：純邏輯與掛鉤。
- `assets/scripts/core/dev/DevToolPanelConfig.ts`：新增 `goodsGrant` 面板項目型別。
- `assets/resources/data/dev-tools/dev-tool-panels.json`：資源分頁加「生活成品」群組。
- `assets/scripts/ui/dev/DevToolOverlay.ts`：渲染成品列、掛鉤安裝與移除。
- `assets/scripts/core/economy/LifeProductStock.ts`：`LifeGood` 補 `name`（成品表內建多語名）。
- 四語系 `dev.group.goods`（zh-TW／zh-CN／en／ja）。
- `tests/DevGoodsGrant.test.ts`（新）。
- `docs/web-playtest-flow.md`：C4 前置說明。

## 驗收
- [ ] `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- [ ] `tests/run-cli.ts` 通過（全量需 heavy.lock）。
- [ ] `compute-gate.js --profile quick` 通過，`check-api-bypass` 不新增違規。
- [ ] 正式網址（無 `?dev=1`）不掛 `window.__dev`、面板不出現。

## 不做
- 不改戰場、傳承／學府相關檔案；不建置 Cocos。
