---
doc_id: doc_task_4139
id: PROG-2-11167
title: 手機貼圖記憶體審計收斂：走動武將骨架與街頭 Q 頭素材配對釋放
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T15:30:00+08:00
finished_at: 2026-12-08T18:00:00+08:00
---

# PROG-2-11167 手機貼圖記憶體審計收斂

## 依據
- 審計 `audit-1208/mobile-texture-mem.md` 第 4 節：列出「直接 resources.load 大型資源、同檔無 release／decRef」的 11 個腳本。
- 逐一確認後，真的漏釋放的只有兩處；其餘屬於快取受控或有界，不改。

## 範圍
- `ui/components/HallStageCrowd.ts`：走動武將 spawn 成功時 `skeletonData.addRef()`，拆節點（`_destroyNodes`）與 `clear()` 時 `decRef()`。
- `ui/life/cocos/StreetQHeadProto.ts`：`loadAssets` 載入的世界底圖 SpriteFrame 與頭像 Texture2D 各 `addRef()` 並記入 `heldAssets`，`onDestroy` 逐一 `decRef()`。

## 不做的事
- `battle/views` 下五個檔（BoardRenderer、SceneBackground、SpriteFrameAnimator、UnitRenderer、BuffGainEffectPool）：交戰鬥專家。
- `LobbyScene.ts`：交給別人。
- `DeployPanel.ts`：icons 只有少數幾張，每次 refresh 走 resources.load 快取，不會隨時間增長，不改。
- `GeneralPortraitPanel.ts`：主路徑已走 `services().resource.loadSpriteFrame`（ResourceManager 保留快取，設計上常駐）；內建 Texture2D 退回路徑在主路徑已含貼圖退回時實際不會命中，不改。
- `PortraitSoftMask.ts`：模組層單例 EffectAsset，設計上常駐，不改。
- `LobbyHallThemeNodeView.ts`：換圖只限主題槽（有界）；注入的 loader 無 addRef 語意，測試替身的 SpriteFrame 沒有 addRef，動了會打斷既有測試。留待之後連同 loader 契約一起處理。

## 驗證條件
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `tests/run-cli.ts` 全過（稀疏工作樹缺圖之失敗另記）。
- `compute-gate quick` 通過。

## 備註
- 2026-12-08 | 狀態: done | 驗證: tsc 0；compute-gate quick 4/4；run-cli 12101 passed、14 failed 皆為稀疏工作樹缺圖檔（與本卡無關）；合併後重跑結果相同 | 變更: 見範圍，實作 PR #3452（squash fa377e560） | 阻塞: 未做實機記憶體量測；LobbyHallThemeNodeView 留待 loader 契約一併處理
