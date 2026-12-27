擋公開疑點：本次範圍內沒發現（聊天 +1、宿舍第 2 年春未實跑，只讀碼/未驗；無引擎、無畫面）。

# v66(d8b852c13e) 對 v65(d485a21e5e) 實玩驗收

## ① 十年 40 季（同種子 20261227；兩邊都用 v66 版 TenYearPlayDriver）
- 開 FY：ten65.json 與 ten66.json 逐欄 0 差異。關 FY：play_tmp/off65/off66.json 0 差異。都 40 季、錯誤 0、沒卡。
- 0 差異原因：驅動的 stageOpen 不走 LobbyScene._rematchEncounter(LobbyScene.ts:13109-13133)，舊地新戰沒被打到。
- 臨時讓驅動接上（wt-66，ZZ_REMATCH=1）：play_tmp/rm1、rm0 的 log/json，40 季完、錯誤 0。
  開 FY 24 場，首場 Y5S1；關 FY 25 場，首場 Y4S4（符合 StageRematch.ts「第 4 年冬起、六關全破」）。
- 與 ten66 的第一個分岔：seasons[16]=Y5S1 多打一場 rematch~16（兵/糧/金/主將精力跟著變，之後為連鎖差異，含子嗣年齡、low-vitality）。亂數次數未逐次計量，分岔點依逐欄比對判定。
- 水攻：theme-flood-fancheng 的舊地新戰實跑過多場（天氣 SUNNY/RAINY/FOG，有勝有敗）；淹水格畫面與範圍未驗。

## ③ 第一年（p.patch，A/B/C 三線，兩邊都 status=0）
- v65 對 v66：B、C 紀錄相同（去 uuid）。A 只差託付孩子名 v65=祖晴、v66=祖念（兩處）。疑點（非擋）：原因未查，推測是性別亂數未固定，未證實。
- 聊天第三次 +1（GameSession.ts:9033、9042 _topUpFirstYearTalk）：腳本沒按聊天，只讀碼。
- 宿舍第 2 年春（life-weeks/opening_roommates_01/02.json seasons 0→4；LobbyScene.ts:3151）：只讀碼。

## 「該關的 63 句」
- 清單：i18n-requests/PROG-story-lines-1229b.json，63 筆（第二年劇情信 25、六少年初見 12、14 位初見 14、旁聽卡 12 鍵）。三開關皆 false：year2-letters.json、child-audit-story.json 的 enabled，first-year-flow.json 的 firstYearMeetLines。
- 第一年三線攔 i18n.t/tr：上述鍵 0 次（A/B/C）。63 句中文在第一年紀錄與十年 json（開、關）中 0 命中。
- 限制：走查不掛全部 UI；十年 json 只含 toast/事件摘要。第二年信與旁聽卡沒在畫面層驗。

## v66 新增句子出現時點
- 舊地新戰・{0}（StageRematch.ts）：實跑出現，Y5S1 起（關 FY 為 Y4S4 起）。
- 存檔失敗 3 句（SaveFailedNotice.ts）、不保存進度 1 句（VolatileSaveNotice.ts）：只讀碼，未出現。
- 「{0} 明年滿 15 歲，可以送去學府」（YearReport.ts）：只讀碼，未攔到。
- child_look 11/15（child-look-story.json enabled=false，不在 63 句內）：只讀碼，攔截 0 次（僅第一年）。

## 未做與下一步
- 聊天 +1：寫腳本對六少年之一按 3 次 dialogue_choice_warm，確認 19→20 且只給一次。
- 宿舍：在第 2 年春（totalSeasons=4）呼叫 LobbyScene 宿舍流程。
- 工作樹 wt-65、wt-66 保留（含臨時改的 tests/）；我的測試行程都已結束。
