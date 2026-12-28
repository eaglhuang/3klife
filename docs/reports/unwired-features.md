# 做好但沒接進遊戲的功能（掃描結果，底 r13＋dc-43～46b）

掃法：assets/scripts 裡沒有被遊戲端引用的模組（只被測試、示範或彼此引用），排除元件類。約 200 支，下表是玩家感受得到的前 15 項。「來歷」以任務卡與檔頭為準；第 2 組判斷由子代理查 git log 與卡片，未逐項實機驗證。

| # | 功能 | 檔案 | 來歷 | 玩家看到什麼 | 接在哪 | 要裁 | 量 |
|---|---|---|---|---|---|---|---|
| 1 | 送禮喜好提示 | GiftPreferenceHint | PROG-2-11378 完成，沒接畫面 | 送禮窗「好像喜歡○○」 | LifeGiftWindow | 否 | 小 |
| 2 | 媒人多兩位人選 | marriage/MatchmakerRankingLinkage | PROG-2-9605 純函式 | 上榜家族候選 2→4 | 媒人彈窗 | 否 | 小 |
| 3 | 出巡組隊 | outing/OutingParty | PROG-2-12591 完成 | 2～3 人各帶專長 | OutingFlow | 否 | 中 |
| 4 | 學府解鎖條件 | nurture/AcademySchoolUnlock | PROG-2-11693 驗證待跑 | 反灰＋還差什麼 | 學府選校 | 門檻待校 | 中 |
| 5 | 大事紀想見誰 | life/MilestonePick | 1226-f／1228-a | 挑一人想見 | 世界大事紀 | 否 | 中 |
| 6 | 二周目傳承目標 | LineageNextRunGoals | PROG-2-11833 | 推薦三個目標 | 傳承頁 | 數值待校 | 中 |
| 7 | 寶物圖鑑 | TreasureCodex | BAG-08；原宿主背包已被 BagFlow 取代 | 曾得寶物與次數 | BagFlow | 否（需查存檔） | 小中 |
| 8 | 風雲榜歷年史冊 | annual_ranking/AnnualRankingHistoryViewer | PROG-2-9601 | 冠軍與殿堂統計 | 風雲榜頁 | 否 | 中 |
| 9 | 上榜祝賀 | annual_ranking/AnnualRankingCongratulation | PROG-2-9601 | ＋5 友誼 | 典禮後 | 需存檔 | 中 |
| 10 | 生活絕招 | LifeSkillUltimates＋Use | PROG-2-12211／12249 | 練到學絕招 | 練習結算 | 需存檔 | 大 |
| 11 | 年度願望 | HeroWishes | PROG-2-10380／11196 | 年初三選一 | 年初流程 | 需裁＋存檔 | 大 |
| 12 | 失城與奪回 | world/CityCapture | PROG-2-11529 進行中 | 諸侯打下城 | 季結 | 需裁＋存檔 | 大 |
| 13 | 君主親征 | RoyalExpedition | PROG-2-11440 | 盟友君主親來 | 盟友援軍 | 需存檔 | 中 |
| 14 | 四大家風 | ClanHeritage | PROG-2-2003 | 全族被動 | 祠堂 | 需存檔 | 大 |
| 15 | 期中考達標目標 | nurture/AcademyMidtermTargets | PROG-2-12275（明寫另卡接線） | 五維與戰法目標 | 學府期中 | 需裁 | 中大 |

## 不要接（已被取代）
SwornBrotherhood（現行 SwornPact）、StreetTalkService、LifeSkillDialogueLine、WorldNewsState（現行 DailyWorldNews）、BeautyContestSchedule、HallMissionReportStack、TreatyPanel、ItemBagController、WarehousePanelController、GiftPickPanel、LobbyEntryButtons。

## 接線時又發現的缺口（2026-12-28）
- 第 3 項出巡組隊：解鎖要「該種任務完成 5／15 次」，存檔沒紀錄；「專長卡」沒有內容。需裁。
- 第 5 項想見誰：大事紀沒有畫面也沒觸發程式。`MilestonePick` 只有知己結親那條路檢查滿 18；動態 SPOUSE 與 `spouseIds()` 兩條沒查，**接線的人要先補（年齡不明不放行）**。
- 第 8 項歷年史冊：`ceremonyArchives` 只有型別，沒寫進存檔；接了是空頁。需裁。
- 第 2 項媒人多兩位：現行固定 3 人，模組是 2／4；「上榜」沒穩定資料。需裁（彈窗本身另在 dc-49 修好）。
