# 大廳「可以升級」小卡（?cityTribute=1）
- 套序：r40 → city-hold-1 → city-hold-2 → city-first-upgrade → city-upgrade-text → city-upgrade-card；底另把 playerSeasonExp=10、keepUpgradeIncome=true 打開（不在任何補丁內）。
- 行為：回大廳且可升時出開場故事同款小卡，按「升級」先出現有「確認升級」框；大城階段改開各城收益總表選類型（讀檔後沒季末快照就照現況算一份）。
- 同城同階本次開遊戲只提示一次（記憶體）；與故事升級卡共用紀錄；別的窗開著就排隊。故事升級卡本身仍是按下直接升。
- 驗證：tsc 0；CityUpgradeCard 5/5（修前 0/5）；相關套件 688/691，3 紅是打開兩個預設值撞到舊的「預設值」斷言，未套本補丁時同樣紅。
- 兩支 bypass 檢查通過；新字 ui.city_upgrade.ready_card 走 i18n-requests。沒目視、沒跑假引擎走查（小卡畫面與確認按鍵在測試中是替身）。
