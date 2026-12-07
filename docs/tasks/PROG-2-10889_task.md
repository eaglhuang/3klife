---
id: PROG-2-10889
title: 擊殺時 SP 飛入（光點沿弧線飛入 SP 條，抵達時脈動）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-07T10:00:00+08:00
doc_id: doc_task_3857
---

# PROG-2-10889 擊殺時 SP 飛入

## 依據
- 側檔 vfx-ux-backlog-1207.md 第 7 項：擊殺只有倒地動畫，SP 圓環沒有任何回饋（教學寫「擊殺敵人累積 SP」）。
- 第 16 項（脈衝環）歸另一組，本卡不做。

## 範圍
- `assets/scripts/battle/shared/KillSpFlyPlan.ts`：純邏輯（參數解析、弧線取樣、池上限 6、減少動態／低畫質降級）。
- `assets/scripts/battle/shared/KillSpTargetRegistry.ts`：SP 條節點登記處（抵達點與脈動對象）。
- `assets/scripts/battle/views/KillSpFlyIn.ts`：單一重用 Graphics 的光點與 SP 條脈動。
- `assets/resources/data/battle-kill-sp-fly.json`：光點數、飛行秒數、弧高、脈動參數（可調）。
- 最小接線：`battle/views/UnitRenderer.ts`（欄位、載入設定、每幀更新、敵方擊殺時呼叫）；`ui/components/ActionCommandComposite.ts`（綁定 SpRing 時登記節點）。
- `tests/KillSpFlyPlan.test.ts`：路徑取樣、池上限、減少動態分支。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；run-cli 單元測試全過。
- 實機待確認：光點抵達位置是否對準 SP 環、手機（sys.isMobile）是否只剩脈動。

## 待裁定
- 「減少動態」玩家設定目前程式內沒有 UI 開關，本卡只讀 localStorage 的 reduceMotion 欄位。

## notes
- 2026-12-07 | in-review | tsc 0 錯；run-cli ALL PASS 11417；compute-gate quick 4/4 通過 | 擊殺 SP 飛入（KillSpFlyIn＋KillSpFlyPlan＋資料檔）；減少動態偏好讀取併入 BattleSettingsView（已列豁免）；順帶修 cutinSupport.ts 既有 [...values()] 違規 | 待實機：光點對準 SP 環、手機只脈動；減少動態尚無設定 UI
- 2026-12-07 | done | 審查修正：脈動基準只記錄一次（KillSpPulseBase）、脈動前停舊 tween 並還原基準；ActionCommandComposite onDestroy 只清自己登記的 SP 環節點（releaseKillSpTarget）；registry 移除 PROG-2-10864 的 doc_task_3788（屬 #3230），--check-collisions 無碰撞；新增單元測試 3 組 | 擊殺 SP 飛入審查修正
