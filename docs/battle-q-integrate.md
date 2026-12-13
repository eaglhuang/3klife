# 戰場 Q 武將載入層／註冊表（battle-q-integrate-r1）

把「bundle manifest → 武將 id → Q Spine 資產」的載入層準備好。**不含任何美術**，也**尚未接進 `SpineGeneralOverlay.ts`**（既有檔一律未改）。總PM 把 bundle 放進指定路徑後，由戰場端呼叫即可。

## 檔案

| 檔案 | 作用 |
|---|---|
| `assets/scripts/battle/shared/QBundleManifest.ts` | manifest 型別＋寬鬆驗證（`schema:1`，缺欄位補 null／空陣列；無 id 略過；重複 id 保留第一筆） |
| `shared/QClipResolver.ts` | 動作 → clip 名稱解析與降級（純函式） |
| `shared/QBundleScale.ts` | 1H（`one_h_px`）→ 戰場 `displayScale` |
| `shared/QLightingSlots.ts` | 與 battle-q-shader-r1 的 slot 接線介面（只有介面，不動 shader） |
| `shared/QGeneralRegistry.ts` | 建表、`lookup()` 回傳可用項或 fallback 理由；`QBundleConfig` |
| `views/QBundleLoader.ts` | cc 薄封裝：讀 manifest、載 `sp.SkeletonData`（有快取，失敗不丟例外） |
| `tests/QGeneralRegistry.test.ts` | 14 個測試（手寫假 manifest 文字） |

## 設定與路徑

`QBundleConfig.qBundleRoot`（預設 `q-bundle`，resources 相對路徑）。總PM 把 bundle 放進 `assets/resources/q-bundle/`（`manifest.json`＋`generals/<id>/…`）。路徑＝`qBundleRoot/<dir>/<skeleton 去副檔名>`，直接給 `resources.load(path, sp.SkeletonData)`。其他設定：`manifestName`、`allowStatuses`（預設 PASS、REVIEW，DRAFT 預設擋下）、`scale`。圖、skeleton、atlas **不進 3klife 版控**。

## 戰場端接法（示意）

```ts
const q = QBundleLoader.shared;
q.init((ready) => {
  const hit = q.lookup('pang_de');
  if (!hit.ok) { /* hit.reason: registry_empty | general_not_found | status_not_allowed | skeleton_missing | invalid_id → 退回現有骨架 */ return; }
  q.loadSkeleton(hit.entry, (data) => { if (!data) return; /* skeleton.skeletonData = data; scale = entry.displayScale ?? 原值 */ });
});
```

`QGeneralEntry` 欄位：`skeletonPath / atlasPath / status / clips / resolvedClips / oneH / displayScale / anchors / footOffset / slots / lighting / mounted / warnings`。`footOffset` 與 `UnitSpineConfig.footOffset` 同形，但 Q 骨架 root＝腳底，所以恆為 (0,0)（`anchors.foot` 是圖像座標，見 `docs/battle-q-loader-review.md`）。

## clip 降級規則

| 動作 | 依序嘗試 |
|---|---|
| idle | idle → null（停 setup pose） |
| walk | walk → run（×0.7）→ idle |
| run | run → walk（×1.4）→ idle |
| attack | attack → null（只靠戰場 lunge／閃白） |
| hit | hit → null |
| death | death → hit 播完淡出 → idle 凍結淡出 → null＋淡出 |
| mount | mount → null（略過上馬過場） |
| ride | ride → idle → null |

`degraded=true`／`reason` 說明降級原因（如 `death_missing_use_hit`）；`hasAnimation` 可再以骨架實際動畫名確認。

## 1H 縮放

`displayScale = DEFAULT_BATTLE_HEAD_PX(24) / one_h_px`（夾 0.02～2；騎乘可給 `mountedFactor`）。**24px 是暫定值**，需總PM 看實機後調整；`one_h_px` 缺漏回 null，沿用原 displayScale 並記 warning。

## 光影接線

`lightingBindingOf(slots, mounted)` 取出 shadow／weapon／其他 slot；`bindShadow(BattleLightingController.shared, binding, sink)` 把 `onShadowStrength` 轉給 shadow slot 的 sink。multiply 混合、pma 等處理仍在 battle-q-shader-r1，此層不碰。

## 尚未驗證

- 沒有 Cocos 編輯器：`QBundleLoader` 的 `resources.load`（manifest 當 JsonAsset、骨架當 `sp.SkeletonData`）未實機跑過。
- 真實 bundle 尚未產出（q_claude_battle_bundle_r1 進行中），只依合約欄位寫並以假 manifest 測。
- 未接進 `SpineGeneralOverlay`，單位建立流程尚未使用此層。
