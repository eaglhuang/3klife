---
id: PROG-2-11060
title: 實跑腳本誤判「出去逛逛仍上鎖」與找不到生活圈入口（腳本問題，非遊戲 bug）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-07T11:00:00+08:00
doc_id: doc_task_3927
---

# PROG-2-11060 實跑腳本 C1／15b-life-enter 誤判

## 依據
- 整合版 int-1207 head 61a790fcd 實跑（round 12）：C1 回報「出去逛逛」仍上鎖，15b-life-enter 回報找不到生活圈入口。
- PR #3310（PROG-2-11004）已修首戰旗標被舊檔洗掉的問題，該修法已在 61a790fcd 內。

## 範圍
- tools_node/playtest-flow.js：C1 改讀「出去逛逛」鈕上的街門／鎖頭圖示節點；15b-life-enter 先認大街疊層是否已開。
- 不改遊戲程式、不改戰場。

## 驗收
- 對 61a790fcd 既有建置重跑：C1 PASS、15b-life-enter 通過（已在大街）。

## 狀態與證據
- 根因（實跑證實）：不是遊戲 bug。(1) C1 腳本用「整個畫面文字」找「未開放」等字，其他面板文字也會中，且鎖頭／街門是圖形不是文字；實跑截圖與節點都顯示街門圖示、無鎖頭。(2) 15b-life-enter：步驟 15 已點「出去逛逛」進了大街，大街疊層開著時入口鈕被收起，腳本卻只找「生活／出去逛逛」文字，判成找不到。(3) 另一種失敗：隨機事件彈窗（如「撫恤遺孤」，選項「庫存吃緊／撥糧施粥」）全螢幕擋輸入，腳本只認三個固定選項，大廳點不到。
- 修法：tools_node/playtest-flow.js 新增 streetGate()（讀 StreetEntryButton 的 GateIcon／LockIcon 與 StreetLayer／LifeProtoLayer）；C1 改讀圖示節點；15b-life-enter 與 enterStreetForCheck 先認大街疊層；dismissEventPopups 加事件主機（SeasonEventHost）備援，點第一個沒有扣數值的選項；雜貨鋪點擊前後記錄命中節點。
- 驗證：對 61a790fcd 既有建置重跑 1920x1080（--steps life,checks）：C1 PASS、15b-life-enter 已在大街、C3 府庫條 PASS。
- 未驗／已知：事件主機備援因該次沒出現新事件未實際點到；雜貨鋪 Body_mkt_grocery 已點中（最上層接收者即該節點）但沒跳出店面面板，原因未查（C4、雜貨鋪買入、市集仍失敗）；C5「略過全部」點不到、812 視窗未重跑。
- 觀察：大廳「出去逛逛」鈕的街門圖示與文字有重疊（截圖可見「出」被遮），屬排版小問題，未動。
