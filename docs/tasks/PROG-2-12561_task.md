---
id: PROG-2-12561
title: 戰場 Q 版四將（大喬、諸葛亮、太史慈、司馬懿）登記進武將素材對照表
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-20T16:20:00+08:00
completed_at: 2026-12-20T17:00:00+08:00
doc_id: doc_task_6408
---

# PROG-2-12561 戰場 Q 版四將接線

## 依據
- 總 PM 12/20：v48（127.0.0.2:8787）已匯入 Grok 四將戰場 Q 版，請實點；實點發現程式的對照表沒有這四位。
- 資源包 `spine/generals/{da_qiao,zhuge_liang,taishi_ci,sima_yi}` 存在（骨架檔名同資料夾名），但 `UnitPresentationConfig.generals` 只有趙雲、張飛、關羽、呂布，`generalSpineConfig` 回 null → 備用外觀。

## 變更
- `assets/scripts/battle/shared/UnitPresentationConfig.ts`：generals 表加 4 筆（name 同資料夾名，footX 暫估 9，與關羽、呂布同）。
- `tests/UnitPresentationCore.test.ts`：新增四將對得到骨架（id 連字號與帶 templateId 兩種）；舊的「草稿未接線」清單移除諸葛亮（照該測試註解：啟用時刪缺條目斷言）。

## 正式出戰路徑核對
- `UnitRenderer.generalSpine(general)` → `generalSpineConfig(general.id, general.templateId, 騎術)`：查表鍵先試 templateId（GEN_… 轉小寫，不在表），再用 id（`da-qiao` → `da_qiao`）。資料表 id 為 da-qiao、zhuge-liang、taishi-ci、sima-yi，會命中。
- 注意：戰場畫「武將單位」一律取 `state.getGeneral(陣營)`＝該方主將的素材，所以只有「當主將」時才會顯示該武將外觀。`?qaBattle=1` 的 `__qaSpawnGeneral` 放上場的單位也只會畫成主將外觀（QA 掛鉤限制，非本卡 bug）；要實點四將須把他們設為主將。

## 驗證
- 單元：UnitPresentationCore、Issue2238UltimatePopupAndStandee、MountedListWiring、SpineMissingFallback 全過；`tsc -p tsconfig.test.json --noEmit` 0 錯。
- 實機：未建置（C 槽／CPU 限制），待總 PM 下版重建後實點；footX 要看圖調。

## notes
- 狀態: 完成（程式與測試），實機待驗。
- 風險: 素材為總 PM 私有匯入、不在倉庫；沒有素材的建置會載入失敗，由 `needsStandeeFallback`／`hasFailed` 回退站牌，不會崩。四將動作剪輯名假設與現有武將相同（idle、dash_in、duel_attack、hit…），若 Grok 骨架的動畫名不同需另調 clips。
