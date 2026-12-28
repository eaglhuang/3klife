# r9 開關全開測試（fe7aeec738 + r9 + pair/all + market-tea-r9）
重跑：bash all.sh（建 wt-flags、跑、移除）；開關改法 toggle.py、driver mkdrv.py、彙總 sum.py → summary.txt、各局 runs/
結論：無例外、console.error、卡住；糧倉/打聽扣加對得上；全開無需二分找錯。
## 開關（路徑在 assets/scripts/，預設）
- ui/life/LifeGranaryModel.ts:15 糧倉 false｜LifeMarketBoardModel.ts:23 市集行情 false｜LifeShopNameModel.ts:83 促銷語 false
- ui/life/LifeSwornModel.ts:74 街頭結義 false（遊戲內無人呼叫打開）
- battle/controllers/BattleController.ts:257 委任放虎符 false（同上）｜battle/shared/UltFreezeGate.ts:11 大招凍結 false
- ui/shared/TallyPendingEffect.ts:13 TALLY_ACTIVE_CASTABLE false（未開未測）
- core/storage/FuMergeMigration.ts:13 傅併傅 true｜core/gacha/GachaRewardFlag.ts:29 限定天井 開（?limitedPity=0 關）
- 網址（僅預覽，預設關）：core/systems/life/TeaBrewFlag.ts:2 teaBrew｜ui/coreux/IntelPurchaseModel.ts:9 intelForecast｜core/world/WorldReportFlags.ts:14 worldSeasonReport｜ui/components/SortieNamePickPanel.ts:15 sortieNamePick｜ui/life/LifeFigureStoryFlag.ts:2 figureStory
- json（resources/data/）：child-audit-story.json:4、child-look-story.json:4、year2-letters.json:4 enabled false；first-year-flow.json:3 firstYearMeetLines false
## 結果（種子 101/202/303；例外、卡住、console.error 全部 0）
| 組合 | 年 | 末銀兩 | 末糧 | 備註 |
|---|---|---|---|---|
| 全關 | 1 | 760 | 2444/2394/2444 | 基準 |
| 全開 | 1 | 560 | 2680/2630/2680 | 銀 -200＝打聽4×50；糧 +236＝糧倉210+委任26 |
| 只糧倉 | 1 | 760 | 2654/2604/2654 | 換8件140＋剩4件季末自換70，吻合 |
| 只委任 | 1 | 760 | 2470/2420/2470 | 放虎符4次，省糧26 |
| 全關/全開 | 10 | 2200/200 | 見 summary | 戰鬥勝負、招募有 17/9/18 季不同 |
| 全開去委任 | 10 | 200 | 見 summary | 每季行動與全關 0 差異 → 差異只來自委任（功能本意） |
| 託付孩子(捷徑) 關/開 | 10 | 2200/200 | 見 summary | 旁聽6張、換樣子11/15歲都有出 |
## 注意
- 存讀檔：讀回時 roster 多補 mentorIds/bloodlineUltimate，全關也一樣，與開關無關。
- 捷徑組全關另有一次 storyMeta 讀回差異，來自 driver 直改記憶體，不算遊戲問題。
- 譯文只在 i18n-requests/PROG-story-lines-1229b*，未併入翻譯表：meetlines 開了無效果；year2／旁聽／換樣子開啟前要先併（畫面未實看，可能露鍵名或不出）。
## 沒走到
- 只有畫面：sortieNamePick、figureStory、大招凍結、各入口按鈕與彈窗（直呼模型/session）。
- 傅併傅：開著但新檔無重複資料；限定天井：沒抽限定池。
- 捷徑：糧倉先 item.grant 成品；結義先灌好感；year2 信強制回合 99 直呼 _claim；託付孩子第二年強制入冊。
