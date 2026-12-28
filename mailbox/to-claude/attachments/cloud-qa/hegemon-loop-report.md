# 坐大到重開天下走查（r29＋recruit-loop 補丁）

假引擎，不是真機，沒目視。`PREVIEW=true`＋網址開關全開（含 `worldTableOn`、`rivalGrowth`、`lateWorldEvents`）＋`applyFirstYearEntry()`；霸主指定魏。路徑省略 `assets/scripts/`。

| 段 | 結果 |
|---|---|
| ① 不應戰丟城 | 通。江陵失守，彈「城池失守」，季報有寫；英靈卡、裝備、名冊不動 |
| ② 守住 | 通到開打：出征入口跳守城窗，代打勝。城保住；戰事結算沒走到（代打不帶 `lordWarId`） |
| ③ 盟友退兵 | 通。圍城立即收掉，城、卡、裝備、名聲不變 |
| 反霸聯盟 | 通。本季消息帶出聯盟 |
| 天下大亂 | 通（占比直接設到九成）。提示兩句；玩家三城、卡、裝備、名聲、名冊保留；舊戰事清掉、諸侯版圖重發（`GameSession._applyEraReshuffle`） |
| 重開後四季、統一天下頁 | 通 |

各段存檔讀回（新 `GameSession`）：天下資料、名聲、卡與裝備、名冊一致。「重開」指大亂後重排的天下與讀檔；設定頁「重新開始」沒走。

## 修一處
諸侯來訪面板顯示原始代碼：美女大會內文 `world.beauty_show.annual.headline`、缺選項時的鈕 `worldStage.choice.ack`（後期事件 `?lateWorldEvents=1` 的字同樣不在翻譯表）。改用既有字串檔當繁中後備（`ui/core/LordInteractionController.ts` `lordTextFallback`）。補丁 `docs/patches/hegemon-loop-r29.patch`。

## 只列不改
1. 守城窗寫「輸了城不會丟……不理會，敵軍久了也會自己收兵」（`ui/scenes/LobbyScene.ts` `_askLordDefense`），但開 `rivalGrowth` 時從沒守過、到期就丟城（主城與最後一城除外）。建議優先改字。
2. 「天下大亂解救」（`core/systems/EraRescue.ts` 洗牌、玩家崩潰分支）沒接線；現行只有諸侯占九成的重排。
3. 坐大上限 `capRatio` 0.65、重排門檻 0.9：只靠坐大很難走到大亂。

## 替代與沒走到
- 替代：劇情關與年終守城的換季擋板關掉；前 11 季直接推；城主、戰事、英靈卡、裝備、名聲直接寫入後存檔；代打後重建大廳元件（`fight.ts` 暫改成 `sortieIn` 空值可過）。
- 沒走到：守城打輸、換季時自動跳的守城提示（這次沒跳出，無法判定是否為寫入手法造成）、去奪回鈕（征伐未解鎖）、盟友由外交畫面結盟、真機畫面與觸控。
