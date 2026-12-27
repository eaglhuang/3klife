# 第一年冬夜襲 first-year-winter-raid（1228b）

worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-raid（detached，已 commit，未 push）

## 做法
- encounters.json 新關：firstYearStory、sortieFoodFloor 20、storyLeadId zhao-yun、storyMustFight、allowQuickResolve never、
  protection { enemyGeneralHpRatio 0.2, turnLimit 5, enemyDeployByTurn [0,1] }；敵軍 2 隊（秋季 3 隊）。敵將沿用張寧（暫定）。
- 只在第一年冬、打贏前是大廳當前關卡。「結束本季」跳提示（迎戰／先回大廳），快轉停在冬天；季節牌小卡有指引。
- 敗北（只限本關、新流程存檔）：不扣民心；自家人不被擒、不陣亡、不受戰傷。軍糧、兵力照正常結算。
- 六少年打本關不看精力、任務、占用（避免卡死）；全員陣亡或被擒且無人可出戰時不擋換季。
- 打贏後大廳出祖茂劇情小卡（寫名字的暫代像；看過記在既有 storyMeta.seen）。台詞鍵 story.first_year.zumao.line1～3 未寫字。
  旁白一句是我寫的暫定文字。祖茂不進 generals.json。
- 首年目標可用 clearedStageIds 含 FIRST_YEAR_WINTER_RAID_ID（FirstYearFlow.ts）判斷。FirstYearGoals.ts 未改。
- 不加存檔欄位、RULE_VER 指紋一致、不動戰鬥規則。

## 量測（趙雲帶隊、軍糧 0、15 組編制×30 種子；含教學／非教學各 450）
| turnLimit | 勝 | 平均回合 |
|---|---|---|
| 10（試過） | 900/900 | 9.80／9.61，5 回合內 0 場 |
| 5（採用） | 900/900 | 5.00 |

重點：敵將最快約第 7 回合才打得到，所以 5 回合版的勝利一律是「撐滿回合判勝」，不是斬敵將；代打從沒輸過。
若要「打倒敵人才算贏」，資料調整做不到 5 回合內，需要另定（例如改地圖／規則）。
量測腳本：scratchpad/raid_measure.ts（放進 worktree 根目錄用 ts-node 跑）。

## 未做：七歲孩子入家族（需存檔欄位，待決定）
| 欄位 | 放哪 | 舊檔預設 |
|---|---|---|
| fosterChild?.name（字串） | PlayerSaveSnapshot 頂層 fosterChild | 沒有此物件＝沒有孩子 |
| fosterChild?.arrivedYear（整數；年齡＝7＋今年−到來年） | 同上 | 同上 |
已打贏本關的存檔可由 clearedStageIds 回補。若要讓孩子成為名冊角色，另需角色資料與圖。紅頭巾只在劇情提及，沒做道具。

## 驗證
tsc -p tsconfig.test.json 0 錯；cc-check 錯誤數改前改後同為 654。
FirstYearWinterRaid 10 項；四處暫時突變（民心、換季擋、挑關、必上）各讓它紅 1 項。未跑全套。
改過的舊斷言：FirstYearYellowTurban（1 年冬改回夜襲）、SixYouths／SpringStreet（劇情關變兩個）、YearEndDefense（快轉 blocked 字串）、SeasonStoryEvents（假 session 補方法）。
另一支「第一年不觸發年底守城」併入時：LobbyScene 的夜襲檢查排在守城檢查之前。
