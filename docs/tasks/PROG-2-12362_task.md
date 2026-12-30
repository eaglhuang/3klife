---
id: PROG-2-12362
title: 補卡：天下大地圖部族事件（PROG-2-12335）結案
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T15:00:00+08:00
doc_id: pending
---

# PROG-2-12362 補卡：PROG-2-12335 部族事件結案

## 依據
- PROG-2-12335（天下大地圖邊緣部族事件）已於 PR #4585 合併（aaddd66649）；該卡當時只有鎖與 i18n 申請檔，沒有卡檔，總 PM 要求補一張簡短 done 卡。

## 範圍
- 部族逐季來犯事件與資訊卡近況、剪影靠近／退走／淡化、族名、拉開位置、紅色來犯箭頭（`FrontierSway`、`FrontierSilhouetteLayer`、`frontier-sway.provisional.json`、`i18n-requests/PROG-2-12335.json`、`tests/world/FrontierRaidEvents.test.ts`、`tests/world/FrontierSway.test.ts`）。

## 驗收
- FrontierSway 8/8、FrontierRaidEvents 9/9；#4585 CI 三項全綠後合併；實機三態（涉事／被擊退／箭頭）在 8769 真地圖手動餵事件驗過，最終箭頭畫面待下一版建置補拍。

## 待裁定
- 無。

## notes
- 2026-12-16 | done | 已合併 #4585（aaddd66649）；箭頭指向被打的城、紅色、箭頭尖加大；紅旗移到帳篷側邊不被上緣切掉；規格文件 `docs/frontier-raid-events-spec.md` 的族名／箭頭／tribeOffsets 參數段落尚未補 | 無
