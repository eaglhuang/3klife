# 出巡選將只列自家可派的人（outing-roster-1228b.patch，第二版，取代第一版）

底：cloud/stack-1228-b a7d55c6cc。

- 是錯，不是刻意：原本傳 data/generals 全武將表；任務板規格寫「依麾下武將」。
- 現在只列自家名冊、且照出戰共用規則派得出去的人（未成年、未畢業、培育中、忙碌、占用、被俘、死亡、退役教官不列）。
- 出巡不扣精力，精力不足不擋（總PM 裁）。
- 名冊有人但一個都派不出去：「現在沒有能派的武將」（申請檔 i18n-requests/outing-roster-1228b.json）；沒有武將才用原句。
- 新增檔：core/outing/OutingCandidates.ts（不附 .meta，請本機端產生）、tests/OutingRosterSource.test.ts、上列申請檔。

## 驗過
tsc 0；本支 2 條測試過；全套 23615 過、4 紅：三支缺圖／圖清單過期、一支 tally_frame_white 缺檔，本支沒改任何圖或清單（沒有另外在底上重跑確認）。

## 沒驗
沒在引擎或手機跑過。
