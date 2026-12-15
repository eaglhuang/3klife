---
doc_id: doc_task_4090
id: PROG-2-11141
title: 街頭路人武將讚嘆泡泡接線（StreetPraise）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T11:30:00+08:00
type: feature
notes: "2026-12-08 | 狀態: done | 驗證: tsc tsconfig.test 錯誤 0；針對性 StreetPraise+StreetQHeadModel 27 過（2 項為 zhang_fei 頭像與 qhead 素材存在檢查，稀疏工作樹缺 png，與本卡無關）；全量 run-cli 16 失敗皆為素材存在檢查（稀疏工作樹），SceneRegistry 中文檢查因行尾問題已修；compute-gate quick 4/4 過 | 變更: StreetPraiseHost（新）、StreetQHeadModel 泡泡來源與優先序、StreetQHeadProto 練完技能後路人讚嘆、測試擴充 | 未驗: 實跑截圖（812x375／1920x1080）待整合建置"
base: claude-haiku/int-1207
---

# PROG-2-11141 街頭路人武將讚嘆泡泡接線（StreetPraise）

## 依據
- 12/08 衝刺題目 T04（rush-1208-topics）：`StreetPraise.ts` 在程式內沒有任何呼叫端，台詞表與測試已寫好，只差接線。
- 玩家在市井大街練完一次生活技能，路過的武將說一句讚嘆或吐槽。

## 範圍
- `assets/scripts/ui/life/StreetPraiseHost.ts`（新增）：持有 StreetPraise 記憶體狀態（不寫存檔，每季由 season 參數歸零），`tryPraiseAny` 依候選順序挑第一位可講的路人。
- `assets/scripts/ui/life/StreetQHeadModel.ts`：`BubbleKind`（peer／line／praise／name）與優先序 `orderByBubblePriority`；`BubbleRequest` 新增 `kind`。
- `assets/scripts/ui/life/cocos/StreetQHeadProto.ts`：`settleEnergy` 取得練習結果後呼叫讚嘆主機；讚嘆泡泡在既有泡泡節點池顯示（不新增節點），仍受 `bubble.maxShown` 限制；讚嘆泡泡顯示 6 秒。
- `tests/StreetPraise.test.ts`（擴充：主機冷卻、每季上限、換季、失敗不寫狀態）。
- `tests/StreetQHeadModel.test.ts`（擴充：泡泡優先序）。

## 不做／待接
- 台詞已在 `assets/resources/data/street-praise-lines.json`，不需要 i18n 分檔。
- 不寫存檔；每季以傳入的 season 值歸零（目前預覽層以 quarter 代入，接正式流程時改傳 totalSeasonsElapsed）。
- 個性目前由 id 雜湊挑一個展示用值，接上武將真實個性後改讀名冊。
- 作品詞條（work）目前街道尚未接入，只用技能 Lv3+ 觸發。

## 驗收
- 單元測試：全域冷卻、同武將冷卻、不連講、每季上限 3、換季歸零、快取鍵（既有與新增主機案例）；泡泡優先序。
- 實跑截圖（812x375 與 1920x1080）：未驗到，待整合建置後補。
